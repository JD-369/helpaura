-- HelpAura 1.8 | Run once in Supabase SQL Editor. Each run creates a NEW private test pair.
-- Keep the two codes in the result private. Use only fictional details.
begin;
create schema if not exists helpaura_private;
revoke all on schema helpaura_private from public, anon, authenticated;
create table if not exists helpaura_private.tests (
  id uuid primary key default gen_random_uuid(),
  customer_hash bytea unique not null,
  worker_hash bytea unique not null,
  expires_at timestamptz not null default now() + interval '7 days',
  online boolean not null default false,
  last_seen timestamptz,
  revision bigint not null default 0
);
create table if not exists helpaura_private.jobs (
  id text not null check(id ~ '^[a-f0-9]{32}$'),
  test_id uuid references helpaura_private.tests on delete cascade not null,
  created_at timestamptz not null default now(),
  body jsonb not null,
  primary key(test_id,id)
);
alter table helpaura_private.tests enable row level security;
alter table helpaura_private.jobs enable row level security;
revoke all on helpaura_private.tests, helpaura_private.jobs from public, anon, authenticated;

-- Only this narrow interface is exposed. Never use a service key in the client.
create or replace function helpaura_private.run_test(p_code uuid, p_role text, p_action text,
  p_payload jsonb default '{}'::jsonb, p_revision bigint default -1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  room helpaura_private.tests%rowtype;
  digest bytea := sha256(convert_to(p_code::text,'UTF8'));
  worker boolean := p_role='provider';
  ts bigint := floor(extract(epoch from now())*1000);
  jid text := p_payload->>'id';
  j jsonb;
  destination jsonb;
  s jsonb;
  mins int;
  price numeric;
  total numeric;
  fee numeric;
  attempts integer;
  verify_error text;
  items jsonb;
  changed boolean := false;
begin
  -- These test codes are separate from signed-in Supabase accounts.
  if to_regnamespace('auth') is not null then
    if auth.uid() is not null then raise exception 'Test access only' using errcode='42501'; end if;
  end if;
  if p_role is null or p_role not in ('customer','provider') or p_code is null
    or p_action is null or p_payload is null or jsonb_typeof(p_payload)<>'object'
    or octet_length(p_payload::text)>12000 then raise exception 'Invalid request'; end if;
  select * into room from helpaura_private.tests
    where ((worker and worker_hash=digest) or (not worker and customer_hash=digest))
      and expires_at>now() for update;
  if not found then raise exception 'Invalid or expired test code' using errcode='42501'; end if;
  if worker and (room.last_seen is null or room.last_seen < now()-interval '8 seconds') then
    update helpaura_private.tests set last_seen=now() where id=room.id returning * into room;
  end if;
  if p_payload ? 'pin' then
    if worker or p_action not in ('post','pin')
      or jsonb_typeof(p_payload#>'{pin,lat}') is distinct from 'number'
      or jsonb_typeof(p_payload#>'{pin,lon}') is distinct from 'number'
      or abs((p_payload#>>'{pin,lat}')::numeric)>85
      or abs((p_payload#>>'{pin,lon}')::numeric)>180
      then raise exception 'Invalid job pin'; end if;
    destination:=jsonb_build_object('lat',round((p_payload#>>'{pin,lat}')::numeric,5),
      'lon',round((p_payload#>>'{pin,lon}')::numeric,5));
  end if;
  if p_action='sync' then null;
  elsif p_action='presence' and worker and jsonb_typeof(p_payload->'online')='boolean' then
    update helpaura_private.tests set online=(p_payload->>'online')::boolean,last_seen=now()
      where id=room.id returning * into room;
  elsif p_action='post' and not worker then
    if coalesce(length(trim(p_payload->>'title')),0) not between 1 and 600
      or coalesce(length(trim(p_payload->>'address')),0) not between 1 and 200
      or coalesce(p_payload->>'category','') !~ '^[a-zA-Z0-9_-]{1,40}$'
      or length(p_payload->>'details')>600
      or (select count(*) from helpaura_private.jobs where test_id=room.id)>=100
      then raise exception 'Check the request or test limit'; end if;
    j:=jsonb_build_object('id',jid,'owner','customer','title',p_payload->>'title',
      'address',p_payload->>'address','category',p_payload->>'category',
      'details',coalesce(p_payload->>'details',''),'phone','','postedAt',ts,'date','','budget',0);
    if destination is not null then j:=j||jsonb_build_object('pin',destination); end if;
    if p_payload->>'urgent'='true' then
      mins:=coalesce((p_payload->>'minutes')::int,0);
      if mins not between 1 and 60 then raise exception 'Invalid expiry'; end if;
      j:=j||jsonb_build_object('urgent',true,'expiresAt',ts+mins*60000);
    else
      s:=p_payload->'schedule';
      if coalesce(s->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'
        or coalesce(s->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'
        then raise exception 'Invalid dates'; end if;
      mins:=extract(epoch from ((s->>'end')::timestamp-(s->>'start')::timestamp))/60;
      price:=round(coalesce((s->>'rate')::numeric,0),2);
      if mins not between 1 and 525600 or price not between 0.01 and 9999999 then raise exception 'Invalid schedule'; end if;
      j:=j||jsonb_build_object('urgent',false,'date',left(s->>'start',10),'budget',round(price*mins/60,2),
        'schedule',jsonb_build_object('start',s->>'start','end',s->>'end','minutes',mins,'rate',price));
      if p_payload->>'providerId' ~ '^p[0-9]{1,5}$' then
        j:=j||jsonb_build_object('providerId',p_payload->>'providerId');
      end if;
    end if;
    insert into helpaura_private.jobs(test_id,id,body) values(room.id,jid,j);
    changed:=true;
  else
    select body into j from helpaura_private.jobs where test_id=room.id and id=jid;
    if j is null or (j ? 'completed' and p_action<>'review') or j ? 'cancelled'
      or (not (j ? 'assigned') and (j->>'expiresAt')::bigint<=ts)
      or (worker and not room.online) then raise exception 'Job unavailable'; end if;
    if worker and p_action='alert' and j->>'urgent'='true' and not (j ? 'assigned')
      and p_payload->>'status' in ('received','shown','opened') then
      if array_position(array['received','shown','opened'],p_payload->>'status') >
        coalesce(array_position(array['received','shown','opened'],j->>'delivery'),0) then
        j:=j||jsonb_build_object('delivery',p_payload->>'status');
      end if;
    elsif worker and p_action='bid' and not (j ?| array['assigned','quotes','providerId'])
      and p_payload->>'bid' ~ '^[a-f0-9]{32}$' then
      price:=round(coalesce((p_payload->>'rate')::numeric,0),2);
      if price not between 0.01 and 9999999 then raise exception 'Invalid price'; end if;
      total:=round(price*coalesce((j#>>'{schedule,minutes}')::int,60)/60,2);
      if total<=0 then raise exception 'Invalid total'; end if;
      j:=j||jsonb_build_object('quotes',jsonb_build_array(jsonb_build_object('id',p_payload->>'bid',
        'provider','provider','name','Demo Provider','rate',price,'total',total)));
    elsif not worker and p_action='choose' and not (j ? 'assigned') and j#>>'{quotes,0,id}'=p_payload->>'bid' then
      j:=j||jsonb_build_object('assigned','provider','selectedQuote',p_payload->>'bid','budget',j#>'{quotes,0,total}');
      if j ? 'schedule' then j:=jsonb_set(j,'{schedule,rate}',j#>'{quotes,0,rate}'); end if;
    elsif worker and p_action='accept' and j ? 'providerId' and not (j ? 'assigned') then
      j:=j||'{"assigned":"provider"}'::jsonb;
    elsif not worker and p_action='pin' and destination is not null and not (j ? 'arrivedAt')
      and (not (j ? 'pin') or not (j ? 'departed')) then
      j:=j||jsonb_build_object('pin',destination);
    elsif worker and p_action='travel_update' and j ? 'assigned' and j ? 'departed' and j ? 'pin'
      and not (j ? 'arrivedAt') and j->>'testPaid'='true' then
      -- Only numeric summaries cross the booking boundary, never a worker GPS fix or route.
      if jsonb_typeof(p_payload->'metres') is distinct from 'number'
        or (p_payload->>'metres')::int not between 0 and 40000000
        or (p_payload ? 'seconds' and (jsonb_typeof(p_payload->'seconds') is distinct from 'number'
          or (p_payload->>'seconds')::int not between 0 and 2592000))
        then raise exception 'Invalid travel update'; end if;
      j:=j||jsonb_build_object('trip',jsonb_strip_nulls(jsonb_build_object(
        'at',ts,'metres',(p_payload->>'metres')::int,'seconds',(p_payload->>'seconds')::int,
        'initial',case when (j#>'{trip,seconds}' is null)=(p_payload->'seconds' is null)
          then coalesce((j#>>'{trip,initial}')::int,(p_payload->>'metres')::int)
          else (p_payload->>'metres')::int end)));
    elsif worker and p_action='depart' and j ? 'assigned' and j->>'testPaid'='true' and not (j ? 'departed') then
      j:=j||jsonb_build_object('departed',ts);
    elsif worker and p_action='arrive' and j ? 'departed' and not (j ? 'arrivedAt') then
      -- Keep the challenge on this job. Only the customer projection includes it.
      j:=j||jsonb_build_object('arrivedAt',ts,'arrivalCode',
        lpad((('x'||left(gen_random_uuid()::text,8))::bit(32)::bigint % 10000)::text,4,'0'));
    elsif worker and p_action='verify' and j ? 'arrivalCode' and not (j ? 'verifiedAt') then
      if (j->>'retryAt')::bigint>ts then verify_error:='locked';
      elsif p_payload->>'code'=j->>'arrivalCode' then
        j:=(j-'arrivalCode'-'attempts'-'retryAt')||jsonb_build_object('verifiedAt',ts);
      else
        attempts:=coalesce((j->>'attempts')::int,0)+1;
        if attempts>=5 then
          j:=(j-'attempts')||jsonb_build_object('retryAt',ts+60000);
          verify_error:='locked';
        else
          j:=j||jsonb_build_object('attempts',attempts);
          verify_error:='incorrect';
        end if;
      end if;
    elsif worker and p_action='start_work' and j ? 'verifiedAt' and not (j ? 'workStartedAt') then
      if exists(select 1 from helpaura_private.jobs where test_id=room.id and body ? 'workStartedAt'
        and not (body ?| array['workEndedAt','completed','cancelled'])) then raise exception 'Work already running'; end if;
      j:=j||jsonb_build_object('workStartedAt',ts);
    elsif worker and p_action='finish_work' and j ? 'workStartedAt' and not (j ? 'workEndedAt') then
      j:=j||jsonb_build_object('workEndedAt',greatest(ts,(j->>'workStartedAt')::bigint));
    elsif not worker and p_action='test_payment' and j ? 'assigned'
      and not (j ?| array['testPaid','departed']) and (j->>'budget')::numeric>0 then
      -- The locked booking is the ledger entry. Never accept a client-supplied amount.
      j:=j||jsonb_build_object('testPaid',true,'wallet',jsonb_build_object(
        'amount',j->'budget','heldAt',ts,'state','held'));
    elsif not worker and p_action='confirm_work' and j ? 'workEndedAt' then
      j:=j||jsonb_build_object('completedAt',ts,'completed',to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD'));
      if j->>'testPaid'='true' then
        j:=j||jsonb_build_object('wallet',coalesce(j->'wallet','{}')||jsonb_build_object(
          'amount',j->'budget','state','released','releasedAt',ts));
      end if;
    elsif not worker and p_action='review' and j ? 'completed' and j ? 'workEndedAt' and not (j ? 'review')
      and p_payload->>'rating' ~ '^[1-5]$' and length(coalesce(p_payload->>'comment',''))<=600 then
      j:=j||jsonb_build_object('review',jsonb_build_object('rating',(p_payload->>'rating')::int,
        'comment',trim(coalesce(p_payload->>'comment',''))));
    elsif worker and p_action='worker_cancel' and j ? 'assigned' and not (j ? 'departed')
      and length(trim(p_payload->>'reason')) between 1 and 240 then
      j:=j||jsonb_build_object('cancelled',jsonb_build_object('reason',trim(p_payload->>'reason'),'at',ts,
        'by','provider','deduction',0,'refund',j->'budget'));
    elsif not worker and p_action='cancel' and not (j ? 'verifiedAt') and length(trim(p_payload->>'reason')) between 1 and 240
      and coalesce((j->>'departed')::bigint,0)=(p_payload->>'travel')::bigint then
      j:=j-'arrivalCode'-'attempts'-'retryAt';
      total:=(j->>'budget')::numeric;
      fee:=case when j ? 'departed' then round(total*0.75,2) else 0 end;
      j:=j||jsonb_build_object('cancelled',jsonb_build_object('reason',p_payload->>'reason','at',ts,
        'deduction',fee,'refund',total-fee));
    elsif p_action='message' and j ? 'assigned' and length(trim(p_payload->>'text')) between 1 and 600
      and coalesce(jsonb_array_length(j->'messages'),0)<100 then
      j:=j||jsonb_build_object('messages',coalesce(j->'messages','[]'::jsonb)||
        jsonb_build_array(jsonb_build_object('sender',p_role,'text',p_payload->>'text')));
    else raise exception 'Action unavailable or status changed'; end if;
    if j ?| array['cancelled','arrivedAt'] then j:=j-'trip'-'pin'; end if;
    if j ? 'cancelled' and j->>'testPaid'='true' then
      j:=j||jsonb_build_object('wallet',coalesce(j->'wallet','{}')||jsonb_build_object(
        'amount',j->'budget','state','refunded','refundedAt',ts,
        'refund',j#>'{cancelled,refund}','deduction',j#>'{cancelled,deduction}'));
    end if;
    update helpaura_private.jobs set body=j where test_id=room.id and id=jid;
    changed:=true;
  end if;
  if changed then
    update helpaura_private.tests set revision=revision+1 where id=room.id returning * into room;
  end if;
  if p_revision is distinct from room.revision then
    select coalesce(jsonb_agg(case when worker then (case when body ? 'assigned' then body else body-'pin'-'trip' end)-'arrivalCode'-'attempts'-'retryAt' else body-'attempts'-'retryAt' end order by created_at desc),'[]'::jsonb) into items
      from helpaura_private.jobs where test_id=room.id
        and (body ? 'assigned' or body ? 'cancelled' or coalesce((body->>'expiresAt')::bigint,ts+1)>ts);
  end if;
  return jsonb_build_object('verifyError',verify_error,'serverNow',ts,'revision',room.revision,'jobs',items,'online',room.online,
    'present',coalesce(room.last_seen>now()-interval '25 seconds',false));
end $$;
revoke all on function helpaura_private.run_test(uuid,text,text,jsonb,bigint) from public, authenticated, anon;
grant usage on schema helpaura_private to anon;
grant execute on function helpaura_private.run_test(uuid,text,text,jsonb,bigint) to anon;

-- The public Data API endpoint runs with the caller's permissions. Direct table access stays blocked.
create or replace function public.helpaura_test(p_code uuid, p_role text, p_action text,
  p_payload jsonb default '{}'::jsonb, p_revision bigint default -1)
returns jsonb language sql security invoker set search_path = '' as $api$
  select helpaura_private.run_test(p_code,p_role,p_action,p_payload,p_revision)
$api$;
revoke all on function public.helpaura_test(uuid,text,text,jsonb,bigint) from public, authenticated, anon;
grant execute on function public.helpaura_test(uuid,text,text,jsonb,bigint) to anon;
notify pgrst, 'reload schema';
commit;

-- Separate codes grant access to ONE test pair only. This creates a fresh pair on each run.
with codes as materialized (select gen_random_uuid() customer_code, gen_random_uuid() worker_code),
created as (
  insert into helpaura_private.tests(customer_hash,worker_hash)
  select sha256(convert_to(customer_code::text,'UTF8')), sha256(convert_to(worker_code::text,'UTF8'))
  from codes returning expires_at
)
select customer_code,worker_code,expires_at from codes cross join created;
