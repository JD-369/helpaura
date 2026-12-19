-- Shared pilot for confirmed Supabase users. Enrol testers privately, never from the app.
create schema if not exists helpaura_private;
create table if not exists helpaura_private.pilot_members (
  email text primary key check(email=lower(trim(email))),
  enabled boolean not null default true
);
create table if not exists helpaura_private.pilot_workers (
  uid uuid primary key references auth.users(id) on delete cascade,
  handle uuid unique not null default gen_random_uuid(),
  label text not null,
  trade text not null,
  online boolean not null default false,
  seen timestamptz not null default now()
);
create table if not exists helpaura_private.pilot_jobs (
  id text primary key check(id ~ '^[a-f0-9]{32}$'),
  customer uuid not null references auth.users(id) on delete cascade,
  target uuid references helpaura_private.pilot_workers(handle),
  created_at timestamptz not null default now(),
  receipts jsonb not null default '{}',
  body jsonb not null
);
create index if not exists pilot_customer on helpaura_private.pilot_jobs(customer);
create index if not exists pilot_target on helpaura_private.pilot_jobs(target);
alter table helpaura_private.pilot_members enable row level security;
alter table helpaura_private.pilot_jobs enable row level security;
alter table helpaura_private.pilot_workers enable row level security;
revoke all on helpaura_private.pilot_members,helpaura_private.pilot_workers,helpaura_private.pilot_jobs
  from public,anon,authenticated;

-- Only attachment IDs travel in snapshots. The same participant checks are
-- applied when fetching bytes, including reassignment and expiry.
alter table helpaura_private.pilot_workers add column if not exists profile jsonb not null default '{}';
create table if not exists helpaura_private.pilot_media (
  id uuid primary key default gen_random_uuid(),
  job text not null references helpaura_private.pilot_jobs(id) on delete cascade,
  content text not null check (octet_length(content) between 24 and 2400000)
);
create index if not exists pilot_media_job on helpaura_private.pilot_media(job);
alter table helpaura_private.pilot_media enable row level security;
revoke all on helpaura_private.pilot_media from public,anon,authenticated;

-- Short-lived call setup messages only. Audio travels between WebRTC peers.
create table if not exists helpaura_private.pilot_signals (
  seq bigint generated always as identity primary key,
  job text not null references helpaura_private.pilot_jobs(id) on delete cascade,
  sender text not null check(sender in ('customer','provider')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists pilot_signals_created on helpaura_private.pilot_signals(created_at);
create index if not exists pilot_signals_job on helpaura_private.pilot_signals(job);
alter table helpaura_private.pilot_signals enable row level security;
revoke all on helpaura_private.pilot_signals from public,anon,authenticated;

-- Distances use a coarse 0.02 degree grid. The roster never includes a worker pin.
create or replace function helpaura_private.nearby_km(a jsonb,b jsonb)
returns integer language sql immutable strict set search_path='' as $$
  select greatest(1,round(6371*acos(least(1,greatest(-1,
    sin(radians(y1))*sin(radians(y2))+cos(radians(y1))*cos(radians(y2))*cos(radians(x1-x2))))))::integer)
  from (select (a->>'lat')::float8 y1,(a->>'lon')::float8 x1,
    round((b->>'lat')::numeric*50)::float8/50 y2,round((b->>'lon')::numeric*50)::float8/50 x2) p
  where y1 is not null and y2 is not null and x1 is not null and x2 is not null
$$;
revoke all on function helpaura_private.nearby_km(jsonb,jsonb) from public,anon,authenticated;

create table if not exists helpaura_private.push_devices(
  token text primary key, actor uuid not null references auth.users(id) on delete cascade,
  role text not null check(role in ('customer','provider')), binding uuid not null,
  seen timestamptz not null default now()
);
alter table helpaura_private.push_devices enable row level security;
revoke all on helpaura_private.push_devices from public,anon,authenticated;

create or replace function helpaura_private.run_work(p_role text, p_action text, p_payload jsonb, p_revision bigint)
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
  destination jsonb;
  area jsonb;
  s jsonb;
  mins int;
  price numeric;
  total numeric;
  fee numeric;
  attempts integer;
  verify_error text;
  items jsonb;
  signals jsonb := '[]';
  extra_ids jsonb := '[]';
  files jsonb := '{}';
  kind text;
  attachment text;
  profile_input jsonb;
  portrait text;
  billing text;
  periods integer;
  starts timestamp;
  ends timestamp;
begin
  if actor is null or not exists (
    select 1 from auth.users a join helpaura_private.pilot_members m on m.email=lower(a.email)
    where a.id=actor and a.email_confirmed_at is not null and m.enabled
  ) then raise exception 'Pilot access required' using errcode='42501'; end if;
  if p_role is null or p_role not in ('customer','provider') or p_action is null
    or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length((p_payload-'photo'-'voice'-'portrait'-'extraPhotos')::text)>12000
    or (p_payload ? 'portrait' and (not worker or p_action<>'sync' or jsonb_typeof(p_payload->'portrait')<>'string'
      or octet_length(p_payload->>'portrait')>180000))
    then raise exception 'Invalid request'; end if;

  if p_action='media' then
    select f.content into attachment from helpaura_private.pilot_media f
      join helpaura_private.pilot_jobs b on b.id=f.job
      where f.id=(p_payload->>'file')::uuid and
        ((not worker and b.customer=actor) or (worker and exists (
          select 1 from helpaura_private.pilot_workers w where w.uid=actor and w.online
          and (b.target=w.handle or (b.target is null and not (b.body ? 'cancelled')))
        ))) and (b.body ?| array['assigned','cancelled'] or coalesce((b.body->>'expiresAt')::bigint,ts+1)>ts);
    if attachment is null then raise exception 'Attachment unavailable' using errcode='42501'; end if;
    return jsonb_build_object('revision',0,'jobs',null,'media',attachment);
  end if;
  foreach kind in array array['photo','voice'] loop
    if p_payload ? kind then
      attachment:=p_payload->>kind;
      if attachment is null or octet_length(attachment)>2400000
        or (p_action<>'post' and not (p_action='message' and kind='voice') and not (p_action='review' and not worker and kind='photo'))
        or (kind='photo' and left(attachment,27)<>'data:image/jpeg;base64,/9j/')
        or (kind='voice' and left(attachment,80) !~ '^data:audio/(mp4|webm|ogg)(;codecs=[a-z0-9."_-]+)?;base64,')
        or split_part(attachment,',',3)<>'' or length(attachment)-length(replace(attachment,',',''))<>1
        or length(decode(split_part(attachment,',',2),'base64'))<4
        then raise exception 'Invalid attachment'; end if;
      files:=files||jsonb_build_object(kind,gen_random_uuid());
    end if;
  end loop;
  if p_payload ? 'extraPhotos' then
    if worker or p_action<>'post' or not (files ? 'photo')
      or jsonb_typeof(p_payload->'extraPhotos')<>'array'
      or jsonb_array_length(p_payload->'extraPhotos') not between 1 and 5
      then raise exception 'Invalid photo count'; end if;
    for attachment in select jsonb_array_elements_text(p_payload->'extraPhotos') loop
      if attachment is null or octet_length(attachment)>2400000
        or left(attachment,27)<>'data:image/jpeg;base64,/9j/'
        or length(attachment)-length(replace(attachment,',',''))<>1
        or length(decode(split_part(attachment,',',2),'base64'))<4
        then raise exception 'Invalid photo'; end if;
      extra_ids:=extra_ids||jsonb_build_array(gen_random_uuid());
    end loop;
    files:=files||jsonb_build_object('extraPhotos',extra_ids);
  end if;
  if p_action='sync' and p_payload ? 'area' and p_payload->'area'<>'null'::jsonb then
    if jsonb_typeof(p_payload#>'{area,lat}') is distinct from 'number' or jsonb_typeof(p_payload#>'{area,lon}') is distinct from 'number'
      or abs((p_payload#>>'{area,lat}')::numeric)>85 or abs((p_payload#>>'{area,lon}')::numeric)>180 then raise exception 'Invalid area'; end if;
    area:=jsonb_build_object('lat',round((p_payload#>>'{area,lat}')::numeric*50)/50,
      'lon',round((p_payload#>>'{area,lon}')::numeric*50)/50);
  end if;
  if p_action='sync' and p_payload ? 'device' then
    if length(coalesce(p_payload#>>'{device,token}','')) not between 30 and 512 or (p_payload#>>'{device,token}') !~ '^[A-Za-z0-9_:-]+$' then raise exception 'Invalid device'; end if;
    insert into helpaura_private.push_devices as d(token,actor,role,binding)
    values(p_payload#>>'{device,token}',actor,p_role,(p_payload#>>'{device,binding}')::uuid)
    on conflict(token) do update set actor=excluded.actor,role=excluded.role,binding=excluded.binding,seen=now()
      where (d.actor,d.role,d.binding) is distinct from (excluded.actor,excluded.role,excluded.binding) or d.seen<now()-interval '12 hours';
  end if;
  if worker then
    if coalesce(label_input,'')='' then label_input:='Service provider'; end if;
    if coalesce(trade_input,'') !~ '^[a-zA-Z0-9_-]{1,40}$' then trade_input:='plumber'; end if;
    insert into helpaura_private.pilot_workers(uid,label,trade)
      values(actor,label_input,trade_input) on conflict(uid) do nothing;
    select * into me from helpaura_private.pilot_workers where uid=actor for update;
    profile_input:=me.profile;
    if p_action='sync' and jsonb_typeof(p_payload->'trades')='array' then
      if jsonb_array_length(p_payload->'trades') not between 1 and 14 or exists (
        select from jsonb_array_elements_text(p_payload->'trades') x where coalesce(x,'') !~ '^[a-zA-Z0-9_-]{1,40}$'
      ) then raise exception 'Invalid services'; end if;
      billing:=coalesce(p_payload->>'unit','hour');
      price:=round(coalesce(p_payload->>'rate',p_payload->>'hourly')::numeric,2);
      if billing not in ('hour','day','month') or price not between 0.01 and 9999999 then raise exception 'Invalid rate'; end if;
      portrait:=nullif(coalesce(p_payload->>'portrait',me.profile->>'portrait'),'');
      if p_payload ? 'portrait' and portrait is not null and
        (left(portrait,27)<>'data:image/jpeg;base64,/9j/' or split_part(portrait,',',2)<>substr(portrait,24)
         or length(decode(substr(portrait,24),'base64'))<4) then raise exception 'Invalid portrait'; end if;
      profile_input:=jsonb_strip_nulls(jsonb_build_object('trades',p_payload->'trades','rate',price,'unit',billing,
        'hourly',case when billing='hour' then price end,'portrait',portrait,
        'area',case when p_payload ? 'area' then area else me.profile->'area' end,
        'city',left(p_payload->>'city',100),'about',left(p_payload->>'about',600),'hours',left(p_payload->>'hours',80)));
    end if;
    if p_action='sync' and (me.profile<>profile_input or me.seen < now()-interval '8 seconds' or me.label<>label_input or me.trade<>trade_input) then
      update helpaura_private.pilot_workers set seen=now(),label=label_input,trade=trade_input,profile=profile_input
        where uid=actor returning * into me;
    end if;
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
  if p_action='sync' then
    delete from helpaura_private.pilot_signals where created_at<now()-interval '45 seconds';
    select coalesce(jsonb_agg(jsonb_build_object('seq',g.seq,'job',g.job,'signal',g.payload) order by g.seq),'[]')
      into signals from helpaura_private.pilot_signals g
      join helpaura_private.pilot_jobs b on b.id=g.job
      where g.seq>coalesce((p_payload->>'afterSignal')::bigint,0) and g.sender<>p_role
        and b.body->>'testPaid'='true' and not (b.body ?| array['completed','cancelled'])
        and ((worker and me.online and b.target=me.handle) or (not worker and b.customer=actor));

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
      starts:=(s->>'start')::timestamp;
      ends:=(s->>'end')::timestamp;
      mins:=extract(epoch from (ends-starts))/60;
      billing:=coalesce(s->>'unit','hour');
      price:=round(coalesce((s->>'rate')::numeric,0),2);
      if mins not between 1 and 525600 or price not between 0.01 and 9999999 then raise exception 'Invalid schedule'; end if;
      -- Recalculate whole days or start-date anniversaries on the server. Ignore client totals.
      if billing='day' then periods:=ceil(mins/1440.0);
      elsif billing='month' then
        periods:=12*(extract(year from ends)-extract(year from starts))+extract(month from ends)-extract(month from starts);
        if starts+make_interval(months=>periods)<ends then periods:=periods+1; end if;
      elsif billing<>'hour' then raise exception 'Invalid pricing unit'; end if;
      total:=case when periods is null then round(price*mins/60,2) else price*periods end;
      if total<=0 then raise exception 'Invalid total'; end if;
      j:=j||jsonb_build_object('urgent',false,'date',left(s->>'start',10),'budget',total,
        'schedule',jsonb_strip_nulls(jsonb_build_object('start',s->>'start','end',s->>'end','minutes',mins,
          'unit',billing,'periods',periods,'rate',price)));
      if p_payload ? 'providerId' then
        select w.handle into recipient from helpaura_private.pilot_workers w
          join auth.users a on a.id=w.uid join helpaura_private.pilot_members m on m.email=lower(a.email)
          -- A booking waits for acceptance. Presence only controls worker actions.
          where w.handle=(p_payload->>'providerId')::uuid and w.uid<>actor
            and m.enabled and a.email_confirmed_at is not null and (w.trade=j->>'category' or w.profile->'trades' ? (j->>'category'))
            -- The legacy 350 default is ambiguous until the provider syncs their actual rate.
            and case when w.profile ? 'rate' then price=(w.profile->>'rate')::numeric and billing=w.profile->>'unit'
              when w.profile ? 'hourly' and (w.profile->>'hourly')::numeric<>350
                then price=(w.profile->>'hourly')::numeric and billing='hour'
              else s ? 'unit' end;
        if recipient is null then raise exception 'Provider unavailable'; end if;
        j:=j||jsonb_build_object('providerId',recipient);
      end if;
    end if;
    insert into helpaura_private.pilot_jobs(customer,id,target,body) values(actor,jid,recipient,j||files);
  else
    select * into work from helpaura_private.pilot_jobs where id=jid and
      ((not worker and customer=actor) or (worker and (target is null or target=me.handle))) for update;
    j:=work.body;
    if j is null or (j ? 'completed' and p_action<>'review') or j ? 'cancelled'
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
    elsif worker and p_action='bid' and work.customer<>actor and not (j ?| array['assigned','providerId'])
      and p_payload->>'bid' ~ '^[a-f0-9]{32}$' and not exists (
        select from jsonb_array_elements(j->'quotes') q where q->>'provider'=me.handle::text or q->>'id'=p_payload->>'bid'
      ) then
      price:=round(coalesce((p_payload->>'rate')::numeric,0),2);
      if price not between 0.01 and 9999999 then raise exception 'Invalid price'; end if;
      periods:=(j#>>'{schedule,periods}')::int;
      total:=case when periods is null then round(price*coalesce((j#>>'{schedule,minutes}')::int,60)/60,2)
        else price*periods end;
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
      if exists(select 1 from helpaura_private.pilot_jobs where target=me.handle and body ? 'workStartedAt'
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
        'comment',trim(coalesce(p_payload->>'comment','')))||files);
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
    elsif p_action='signal' and j ? 'assigned' and j->>'testPaid'='true' and work.target is not null
      and p_payload->'signal'->>'id' ~ '^[a-f0-9]{32}$'
      and p_payload->'signal'->>'type' in ('ring','accept','sdp','ice','end') then
      if (select count(*) from helpaura_private.pilot_signals where job=jid and sender=p_role
          and created_at>now()-interval '45 seconds')>=96 then raise exception 'Call limit reached'; end if;
      if p_payload->'signal'->>'type'='end' then
        delete from helpaura_private.pilot_signals where job=jid and payload->>'id'=p_payload->'signal'->>'id';
      end if;
      insert into helpaura_private.pilot_signals(job,sender,payload) values(jid,p_role,p_payload->'signal');
      return jsonb_build_object('revision',0,'jobs',null);
    elsif p_action='message' and j ? 'assigned' and (length(trim(p_payload->>'text')) between 1 and 600 or (files ? 'voice' and p_payload->>'text'=''))
      and coalesce(jsonb_array_length(j->'messages'),0)<100 then
      j:=j||jsonb_build_object('messages',coalesce(j->'messages','[]'::jsonb)||
        jsonb_build_array(jsonb_build_object('sender',p_role,'text',p_payload->>'text')||files));
    else raise exception 'Action unavailable or status changed'; end if;
    if j ?| array['cancelled','arrivedAt'] then j:=j-'trip'-'pin'; end if;
    if j ? 'cancelled' and j->>'testPaid'='true' then
      j:=j||jsonb_build_object('wallet',coalesce(j->'wallet','{}')||jsonb_build_object(
        'amount',j->'budget','state','refunded','refundedAt',ts,
        'refund',j#>'{cancelled,refund}','deduction',j#>'{cancelled,deduction}'));
    end if;
    update helpaura_private.pilot_jobs set body=j,target=work.target,receipts=work.receipts where id=jid;
  end if;

  insert into helpaura_private.pilot_media(id,job,content)
    select value::uuid,jid,p_payload->>key from jsonb_each_text(files-'extraPhotos');
  insert into helpaura_private.pilot_media(id,job,content)
    select x.value::uuid,jid,p_payload->'extraPhotos'->>(x.ord::int-1)
      from jsonb_array_elements_text(extra_ids) with ordinality x(value,ord);

  -- Redact addresses until acceptance. A worker sees only their own quotes and alert receipts.
  select coalesce(jsonb_agg(
    case when not worker then b.body-'attempts'-'retryAt' else
      ((case when b.body ? 'assigned' then b.body else b.body-'pin'-'trip' end)-'delivery'-'quotes'-'arrivalCode'-'attempts'-'retryAt') || jsonb_build_object(
        'nearbyKm',helpaura_private.nearby_km(me.profile->'area',b.body->'pin'),
        'address',case when b.body ? 'assigned' then b.body->>'address' else 'Shared after acceptance' end,
        'delivery',b.receipts->>me.handle::text,
        'quotes',coalesce((select jsonb_agg(q) from jsonb_array_elements(b.body->'quotes') q
          where q->>'provider'=me.handle::text),'[]'::jsonb)) end
    order by b.created_at desc,b.id),'[]') into items
    from helpaura_private.pilot_jobs b
    where ((not worker and b.customer=actor) or
      (worker and (b.target=me.handle or (b.target is null and b.customer<>actor and not (b.body ? 'cancelled')))))
      and (b.body ?| array['assigned','cancelled'] or coalesce((b.body->>'expiresAt')::bigint,ts+1)>ts);
  if not worker then
    select coalesce(jsonb_agg((w.profile-'area')||jsonb_build_object('id',w.handle,'name',w.label,'trade',w.trade,
      'rating',reviews.stars,'reviewCount',reviews.total,'nearbyKm',helpaura_private.nearby_km(area,w.profile->'area'),
      'available',w.online and w.seen>now()-interval '25 seconds') order by w.handle),'[]'),
      coalesce(bool_or(w.online and w.seen>now()-interval '25 seconds'),false)
      into roster,connected from helpaura_private.pilot_workers w
      join auth.users a on a.id=w.uid join helpaura_private.pilot_members m on m.email=lower(a.email)
      cross join lateral (
        select round(avg((rated.body#>>'{review,rating}')::numeric),1) stars,count(*) total
        from helpaura_private.pilot_jobs rated where rated.target=w.handle and rated.body ? 'completed'
          and rated.body ? 'review' and not (rated.body ? 'cancelled')
      ) reviews
      where m.enabled and a.email_confirmed_at is not null and w.uid<>actor;
  else
    connected:=me.online;
  end if;
  -- A per-view fingerprint avoids sending unchanged jobs or disclosing other users' activity.
  rev:=('x'||substr(md5(items::text||coalesce(roster::text,'')),1,12))::bit(48)::bigint;
  return jsonb_build_object('signals',signals,'verifyError',verify_error,'serverNow',ts,'revision',rev,'jobs',case when p_revision is distinct from rev then items end,
    'workers',case when p_revision is distinct from rev then roster end,'online',connected,'present',connected);
end $$;
revoke all on function helpaura_private.run_work(text,text,jsonb,bigint) from public,anon,authenticated;
grant usage on schema helpaura_private to authenticated;
grant execute on function helpaura_private.run_work(text,text,jsonb,bigint) to authenticated;
create or replace function public.helpaura_work(p_role text,p_action text,p_payload jsonb default '{}',p_revision bigint default -1)
returns jsonb language sql security invoker set search_path = '' as $api$
  select helpaura_private.run_work(p_role,p_action,p_payload,p_revision)
$api$;
revoke all on function public.helpaura_work(text,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.helpaura_work(text,text,jsonb,bigint) to authenticated;
notify pgrst, 'reload schema';
