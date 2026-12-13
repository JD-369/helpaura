-- Shared pilot for confirmed Supabase users. Enrol testers privately, never from the app.
create schema if not exists helpaura_private;
create table helpaura_private.pilot_members (
  email text primary key check(email=lower(trim(email))),
  enabled boolean not null default true
);
create table helpaura_private.pilot_workers (
  uid uuid primary key references auth.users(id) on delete cascade,
  handle uuid unique not null default gen_random_uuid(),
  label text not null,
  trade text not null,
  online boolean not null default false,
  seen timestamptz not null default now()
);
create table helpaura_private.pilot_jobs (
  id text primary key check(id ~ '^[a-f0-9]{32}$'),
  customer uuid not null references auth.users(id) on delete cascade,
  target uuid references helpaura_private.pilot_workers(handle),
  created_at timestamptz not null default now(),
  receipts jsonb not null default '{}',
  body jsonb not null
);
create index pilot_customer on helpaura_private.pilot_jobs(customer);
create index pilot_target on helpaura_private.pilot_jobs(target);
alter table helpaura_private.pilot_members enable row level security;
alter table helpaura_private.pilot_jobs enable row level security;
alter table helpaura_private.pilot_workers enable row level security;
revoke all on helpaura_private.pilot_members,helpaura_private.pilot_workers,helpaura_private.pilot_jobs
  from public,anon,authenticated;

create function helpaura_private.run_work(p_role text, p_action text, p_payload jsonb, p_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  me helpaura_private.pilot_workers%rowtype;
  work helpaura_private.pilot_jobs%rowtype;
  label_input text := left(trim(p_payload->>'name'),48);
  trade_input text := p_payload->>'trade';
  roster jsonb;
  chosen jsonb;
  recipient uuid;
  connected boolean;
  rev bigint;
  worker boolean := p_role='provider';
  ts bigint := floor(extract(epoch from now())*1000);
  jid text := p_payload->>'id';
  j jsonb;
  s jsonb;
  mins int;
  price numeric;
  total numeric;
  fee numeric;
  items jsonb;
begin
  if actor is null or not exists (
    select 1 from auth.users a join helpaura_private.pilot_members m on m.email=lower(a.email)
    where a.id=actor and a.email_confirmed_at is not null and m.enabled
  ) then raise exception 'Pilot access required' using errcode='42501'; end if;
  if p_role is null or p_role not in ('customer','provider') or p_action is null
    or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>12000
    then raise exception 'Invalid request'; end if;

  if worker then
    if coalesce(label_input,'')='' then label_input:='Service provider'; end if;
    if coalesce(trade_input,'') !~ '^[a-zA-Z0-9_-]{1,40}$' then trade_input:='plumber'; end if;
    insert into helpaura_private.pilot_workers(uid,label,trade)
      values(actor,label_input,trade_input) on conflict(uid) do nothing;
    select * into me from helpaura_private.pilot_workers where uid=actor for update;
    if p_action='sync' and (me.seen < now()-interval '8 seconds' or me.label<>label_input or me.trade<>trade_input) then
      update helpaura_private.pilot_workers set seen=now(),label=label_input,trade=trade_input
        where uid=actor returning * into me;
    end if;
  end if;
  if p_action='sync' then null;
  elsif p_action='presence' and worker and jsonb_typeof(p_payload->'online')='boolean' then
    update helpaura_private.pilot_workers set online=(p_payload->>'online')::boolean,seen=now()
      where uid=actor returning * into me;
  elsif p_action='post' and not worker then
    if coalesce(length(trim(p_payload->>'title')),0) not between 1 and 600
      or coalesce(length(trim(p_payload->>'address')),0) not between 1 and 200
      or coalesce(p_payload->>'category','') !~ '^[a-zA-Z0-9_-]{1,40}$'
      or length(p_payload->>'details')>600
      or (select count(*) from helpaura_private.pilot_jobs where customer=actor and not (body ?| array['completed','cancelled']) and (body ? 'assigned' or coalesce((body->>'expiresAt')::bigint,ts+1)>ts))>=100
      then raise exception 'Check the request or test limit'; end if;
    j:=jsonb_build_object('id',jid,'owner','customer','title',p_payload->>'title',
      'customer',coalesce(nullif(label_input,''),'Customer'),'address',p_payload->>'address','category',p_payload->>'category',
      'details',coalesce(p_payload->>'details',''),'phone','','postedAt',ts,'date','','budget',0);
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
      if p_payload ? 'providerId' then
        select w.handle into recipient from helpaura_private.pilot_workers w
          join auth.users a on a.id=w.uid join helpaura_private.pilot_members m on m.email=lower(a.email)
          where w.handle=(p_payload->>'providerId')::uuid and w.online and w.seen>now()-interval '25 seconds'
            and m.enabled and a.email_confirmed_at is not null and w.trade=j->>'category' and price=350;
        if recipient is null then raise exception 'Provider unavailable'; end if;
        j:=j||jsonb_build_object('providerId',recipient);
      end if;
    end if;
    insert into helpaura_private.pilot_jobs(customer,id,target,body) values(actor,jid,recipient,j);
  else
    select * into work from helpaura_private.pilot_jobs where id=jid and
      ((not worker and customer=actor) or (worker and (target is null or target=me.handle))) for update;
    j:=work.body;
    if j is null or j ? 'completed' or j ? 'cancelled'
      or (not (j ? 'assigned') and (j->>'expiresAt')::bigint<=ts)
      or (worker and not me.online) then raise exception 'Job unavailable'; end if;
    if worker and p_action='alert' and j->>'urgent'='true' and not (j ? 'assigned')
      and p_payload->>'status' in ('shown','opened') then
      if (work.receipts->>me.handle::text) is distinct from 'opened' then
        work.receipts:=work.receipts||jsonb_build_object(me.handle::text,p_payload->>'status');
      end if;
      if (j->>'delivery') is distinct from 'opened' then
        j:=j||jsonb_build_object('delivery',p_payload->>'status');
      end if;
    elsif worker and p_action='bid' and not (j ?| array['assigned','providerId'])
      and p_payload->>'bid' ~ '^[a-f0-9]{32}$' and not exists (
        select from jsonb_array_elements(j->'quotes') q where q->>'provider'=me.handle::text or q->>'id'=p_payload->>'bid'
      ) then
      price:=round(coalesce((p_payload->>'rate')::numeric,0),2);
      if price not between 0.01 and 9999999 then raise exception 'Invalid price'; end if;
      total:=round(price*coalesce((j#>>'{schedule,minutes}')::int,60)/60,2);
      if total<=0 then raise exception 'Invalid total'; end if;
      j:=j||jsonb_build_object('quotes',coalesce(j->'quotes','[]')||jsonb_build_array(jsonb_build_object(
        'id',p_payload->>'bid','provider',me.handle,'name',me.label,'rate',price,'total',total)));
    elsif not worker and p_action='choose' and not (j ? 'assigned') then
      select q into chosen from jsonb_array_elements(j->'quotes') q where q->>'id'=p_payload->>'bid';
      if chosen is null then raise exception 'Unknown quote'; end if;
      work.target:=(chosen->>'provider')::uuid;
      j:=j||jsonb_build_object('assigned','provider','selectedQuote',p_payload->>'bid','budget',chosen->'total');
      if j ? 'schedule' then j:=jsonb_set(j,'{schedule,rate}',chosen->'rate'); end if;
    elsif worker and p_action='accept' and j ? 'providerId' and not (j ? 'assigned') then
      j:=j||'{"assigned":"provider"}'::jsonb;
    elsif worker and p_action='depart' and j ? 'assigned' and not (j ? 'departed') then
      j:=j||jsonb_build_object('departed',ts);
    elsif worker and p_action='complete' and j ? 'departed' then
      j:=j||jsonb_build_object('completedAt',ts,'completed',to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD'));
    elsif not worker and p_action='cancel' and length(trim(p_payload->>'reason')) between 1 and 240
      and coalesce((j->>'departed')::bigint,0)=(p_payload->>'travel')::bigint then
      total:=(j->>'budget')::numeric;
      fee:=case when j ? 'departed' then round(total*0.75,2) else 0 end;
      j:=j||jsonb_build_object('cancelled',jsonb_build_object('reason',p_payload->>'reason','at',ts,
        'deduction',fee,'refund',total-fee));
    elsif p_action='message' and j ? 'assigned' and length(trim(p_payload->>'text')) between 1 and 600
      and coalesce(jsonb_array_length(j->'messages'),0)<100 then
      j:=j||jsonb_build_object('messages',coalesce(j->'messages','[]'::jsonb)||
        jsonb_build_array(jsonb_build_object('sender',p_role,'text',p_payload->>'text')));
    else raise exception 'Action unavailable or status changed'; end if;
    update helpaura_private.pilot_jobs set body=j,target=work.target,receipts=work.receipts where id=jid;
  end if;

  -- Redact addresses until acceptance. A worker sees only their own quotes and alert receipts.
  select coalesce(jsonb_agg(
    case when not worker then b.body else
      (b.body-'delivery'-'quotes') || jsonb_build_object(
        'address',case when b.body ? 'assigned' then b.body->>'address' else 'Shared after acceptance' end,
        'delivery',b.receipts->>me.handle::text,
        'quotes',coalesce((select jsonb_agg(q) from jsonb_array_elements(b.body->'quotes') q
          where q->>'provider'=me.handle::text),'[]'::jsonb)) end
    order by b.created_at desc,b.id),'[]') into items
    from helpaura_private.pilot_jobs b
    where ((not worker and b.customer=actor) or
      (worker and (b.target=me.handle or (b.target is null and not (b.body ? 'cancelled')))))
      and (b.body ?| array['assigned','cancelled'] or coalesce((b.body->>'expiresAt')::bigint,ts+1)>ts);
  if not worker then
    select coalesce(jsonb_agg(jsonb_build_object('id',w.handle,'name',w.label,'trade',w.trade,
      'available',w.online and w.seen>now()-interval '25 seconds') order by w.handle),'[]'),
      coalesce(bool_or(w.online and w.seen>now()-interval '25 seconds'),false)
      into roster,connected from helpaura_private.pilot_workers w
      join auth.users a on a.id=w.uid join helpaura_private.pilot_members m on m.email=lower(a.email)
      where m.enabled and a.email_confirmed_at is not null;
  else
    connected:=me.online;
  end if;
  -- A per-view fingerprint avoids sending unchanged jobs or disclosing other users' activity.
  rev:=('x'||substr(md5(items::text||coalesce(roster::text,'')),1,12))::bit(48)::bigint;
  return jsonb_build_object('revision',rev,'jobs',case when p_revision is distinct from rev then items end,
    'workers',roster,'online',connected,'present',connected);
end $$;
revoke all on function helpaura_private.run_work(text,text,jsonb,bigint) from public,anon,authenticated;
grant usage on schema helpaura_private to authenticated;
grant execute on function helpaura_private.run_work(text,text,jsonb,bigint) to authenticated;
create function public.helpaura_work(p_role text,p_action text,p_payload jsonb default '{}',p_revision bigint default -1)
returns jsonb language sql security invoker set search_path = '' as $api$
  select helpaura_private.run_work(p_role,p_action,p_payload,p_revision)
$api$;
revoke all on function public.helpaura_work(text,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.helpaura_work(text,text,jsonb,bigint) to authenticated;
notify pgrst, 'reload schema';
