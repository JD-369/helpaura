create unique index if not exists push_device_binding on helpaura_private.push_devices(binding);
-- Run after work.sql, with pg_net and Vault enabled and the sender in Vault.
create table if not exists helpaura_private.push_events(
  ticket uuid primary key default gen_random_uuid(),
  expires timestamptz not null default now()+interval '2 minutes',
  event_key text not null, title text not null, bindings uuid[] not null
);
alter table helpaura_private.push_events enable row level security;
revoke all on helpaura_private.push_events from public,anon,authenticated;
create or replace function helpaura_private.booking_push()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  j jsonb:=new.body;
  prev jsonb:=coalesce(old.body,'{}'::jsonb);
  kind text;
  title text;
  recipients uuid[];
  ticket uuid;
  messages int:=coalesce(jsonb_array_length(j->'messages'),0);
begin
  -- Identical milestone keys let the Android bridge suppress foreground duplicates.
  if tg_op='INSERT' then
    kind:='post';
    title:=case when j->>'urgent'='true' then 'Emergency request' when new.target is null then 'New job request' else 'New direct booking' end;
  elsif j ? 'cancelled' and not prev ? 'cancelled' then
    kind:='cancel'; title:='Booking cancelled';
  elsif j ? 'review' and not prev ? 'review' then
    kind:='rating'; title:='New rating';
  elsif j ? 'completed' and not prev ? 'completed' then
    kind:='credit'; title:='Work confirmed · Earnings credited';
  elsif j ? 'workEndedAt' and not prev ? 'workEndedAt' then
    kind:='finished'; title:='Work finished · Please confirm';
  elsif j ? 'workStartedAt' and not prev ? 'workStartedAt' then
    kind:='started'; title:='Work started';
  elsif j ? 'verifiedAt' and not prev ? 'verifiedAt' then
    kind:='verified'; title:='Arrival verified';
  elsif j ? 'arrivedAt' and not prev ? 'arrivedAt' then
    kind:='arrive'; title:='Worker arrived · Open your code';
  elsif j ? 'departed' and not prev ? 'departed' then
    kind:='depart'; title:='Worker is on the way';
  elsif j ? 'testPaid' and not prev ? 'testPaid' then
    kind:='payment'; title:='Test payment received · Journey unlocked';
  elsif j ? 'assigned' and not prev ? 'assigned' then
    kind:='accepted'; title:=case when j ? 'selectedQuote' then 'Your quote was accepted' else 'Your booking was accepted' end;
  elsif messages>coalesce(jsonb_array_length(prev->'messages'),0) then
    kind:='message-'||(messages-1);
    title:=case when (j->'messages'->-1) ? 'voice' then 'New voice note' else 'New chat message' end;
  elsif coalesce(jsonb_array_length(j->'quotes'),0)>coalesce(jsonb_array_length(prev->'quotes'),0) then
    kind:='bid-'||(j->'quotes'->-1->>'id'); title:='New quote';
  elsif j->>'delivery'='opened' and prev->>'delivery' is distinct from 'opened' then
    kind:='opened'; title:='A worker opened your emergency';
  else return new; end if;

  select array_agg(d.binding) into recipients from helpaura_private.push_devices d
    left join helpaura_private.pilot_workers w on w.uid=d.actor
    where d.seen>now()-interval '30 days' and d.actor is distinct from auth.uid()
    and ((d.role='customer' and d.actor=new.customer) or
         (d.role='provider' and d.actor<>new.customer and
            (w.handle=new.target or (new.target is null and kind='post' and w.online))));
  if recipients is null then return new; end if;
  delete from helpaura_private.push_events where expires<now();
  insert into helpaura_private.push_events(event_key,title,bindings)
    values(new.id||':'||kind,title,recipients) returning push_events.ticket into ticket;
  perform net.http_post(
    url:='https://dznpdggejkekwlmmibtc.supabase.co/functions/v1/booking-push',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||
      (select decrypted_secret from vault.decrypted_secrets where name='helpaura_gateway_125')),
    body:=jsonb_build_object('ticket',ticket),timeout_milliseconds:=12000);
  return new;
exception when others then
  raise warning 'Booking alert unavailable (%).',sqlstate;
  return new;
end $$;
revoke all on function helpaura_private.booking_push() from public,anon,authenticated;
drop trigger if exists booking_push on helpaura_private.pilot_jobs;
create trigger booking_push after insert or update of body on helpaura_private.pilot_jobs
  for each row execute function helpaura_private.booking_push();

-- Only the Edge Function can claim a pending delivery. The ticket is single-use.
create or replace function helpaura_private.claim_push(p_ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e helpaura_private.push_events%rowtype; devices jsonb;
begin
  delete from helpaura_private.push_events where ticket=p_ticket and expires>now() returning * into e;
  if e.ticket is null then return null; end if;
  select jsonb_agg(jsonb_build_object('token',d.token,'binding',d.binding)) into devices
    from helpaura_private.push_devices d
    join auth.users a on d.actor=a.id join helpaura_private.pilot_members m on m.email=lower(a.email)
    where d.binding=any(e.bindings) and m.enabled and a.email_confirmed_at is not null;
  if devices is null and e.event_key<>'validate' then return null; end if;
  return jsonb_build_object('devices',coalesce(devices,'[]'::jsonb),'key',e.event_key,'title',e.title,
    'sender',(select decrypted_secret::jsonb from vault.decrypted_secrets where name='helpaura_sender_125'));
end $$;
revoke all on function helpaura_private.claim_push(uuid) from public,anon,authenticated;
grant usage on schema helpaura_private to service_role;
grant execute on function helpaura_private.claim_push(uuid) to service_role;
create or replace function public.helpaura_claim_push(p_ticket uuid)
returns jsonb language sql security invoker set search_path='' as $api$
  select helpaura_private.claim_push(p_ticket)
$api$;
revoke all on function public.helpaura_claim_push(uuid) from public,anon,authenticated;
grant execute on function public.helpaura_claim_push(uuid) to service_role;
notify pgrst,'reload schema';
