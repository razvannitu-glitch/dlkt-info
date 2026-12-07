-- One transaction adds the pilot schema and its complete versioned attestation.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
do $pre$
declare prior jsonb:=public.dlkt_info_read_database_readiness();
begin
 if prior->>'ready' is distinct from 'true' or prior->>'schemaFingerprint' is distinct from '602faa7fff15ce376eeab49f9fdaf5df23f3c909dd23bd238bf5bbf957fd9c58'
 or prior->>'schemaRevision' is distinct from '20261129214232_dlkt_info_news_history_storage' then raise exception 'PUSH_BASELINE_INVALID'; end if;
end $pre$;
-- The pilot is inactive until an operator provisions one owner and a server capability hash.
create table dlkt_info_private.reminder_push_pilot (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  admissions jsonb not null default '{}',
  zone_since timestamptz,
  last_tick timestamptz,
  armed_at timestamptz,
  first_enrolled_at timestamptz,
  tick_count integer not null default 0 check(tick_count between 0 and 6),
  started_at timestamptz not null default clock_timestamp(),
  ends_at timestamptz,
  reserved_count integer not null default 0 check (reserved_count between 0 and 5),
  check (isfinite(started_at) and ((armed_at is null and ends_at is null and tick_count=0) or
    (armed_at is not null and first_enrolled_at is not null and armed_at>=first_enrolled_at and isfinite(ends_at) and ends_at=armed_at+interval '5 minutes'))),
  enabled boolean not null default false
);
create table dlkt_info_private.reminder_push_devices (
  id uuid primary key,
  owner_id uuid not null references dlkt_info_private.reminder_push_pilot(owner_id) on delete cascade,
  endpoint_hash text not null unique check (endpoint_hash ~ '^[a-f0-9]{64}$'),
  binding_hash text not null check (binding_hash ~ '^[a-f0-9]{64}$'),
  sealed text not null check (length(sealed) between 60 and 6000 and sealed ~ '^[A-Za-z0-9_-]+$'),
  timezone text not null check (length(timezone) between 1 and 100),
  version uuid not null default gen_random_uuid(),
  enabled_at timestamptz not null default clock_timestamp()
);
create table dlkt_info_private.reminder_push_receipts (
  device_id uuid not null references dlkt_info_private.reminder_push_devices(id) on delete cascade,
  tag text not null check (tag ~ '^[a-f0-9]{32}$'),
  due_at timestamptz not null,
  device_version uuid not null,
  status text not null default 'reserved' check(status in ('reserved','accepted','expired','rejected','unknown')),
  primary key (device_id,tag)
);
alter table dlkt_info_private.reminder_push_pilot enable row level security;
alter table dlkt_info_private.reminder_push_devices enable row level security;
alter table dlkt_info_private.reminder_push_receipts enable row level security;
revoke all on dlkt_info_private.reminder_push_pilot, dlkt_info_private.reminder_push_devices,
  dlkt_info_private.reminder_push_receipts from public, anon, authenticated, service_role;

-- Record independently when each case's delivery-affecting choices became eligible.
-- An edit to another record or to a label cannot consume this case's pending alert.
create function dlkt_info_private.reminder_push_track_changes()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  pilot dlkt_info_private.reminder_push_pilot%rowtype;
  uid uuid;
  memory text;
  state jsonb;
  before_zone text;
  after_zone text;
  item jsonb;
  rule jsonb;
  previous jsonb;
  old_cases jsonb;
  admitted jsonb := '{}';
  item_id text;
  signature text;
  at_time timestamptz := clock_timestamp();
begin
  if tg_op='DELETE' then uid:=old.owner_id;memory:=old.memory_key;
  else uid:=new.owner_id;memory:=new.memory_key;state:=new.state->'value';end if;
  if memory not in ('wallet-reminders-v1','wallet-profile-v1') then return null;end if;
  select * into pilot from dlkt_info_private.reminder_push_pilot p where p.owner_id=uid and p.enabled and p.first_enrolled_at is not null and (p.armed_at is not null or at_time<p.started_at+interval '7 days') and (p.ends_at is null or at_time<p.ends_at) and p.reserved_count<5 for update;
  if not found then return null;end if;
  if memory='wallet-profile-v1' then
    if tg_op<>'INSERT' then before_zone:=old.state->'value'->>'timezone';end if;
    after_zone:=state->>'timezone';
    if after_zone is distinct from before_zone then update dlkt_info_private.reminder_push_pilot set zone_since=at_time where singleton;end if;
    return null;
  end if;
  if tg_op='UPDATE' and jsonb_typeof(old.state->'value'->'cases')='array' then old_cases:=old.state->'value'->'cases';else old_cases:='[]';end if;
  if jsonb_typeof(state->'cases')='array' and jsonb_array_length(state->'cases')<=24 then
    for item in select value from jsonb_array_elements(state->'cases') loop
      item_id:=item->>'id';
      if item_id is null or length(item_id)<>36 or item->'phone' is distinct from 'true'::jsonb or item->'resolved' is distinct from 'false'::jsonb then continue;end if;
      rule:=case when jsonb_typeof(item->'override')='object' then item->'override' else state->'rules'->(item->>'kind') end;
      if rule is null or rule->>'mode' not in ('digest','alert') then continue;end if;
      signature:=encode(sha256(convert_to(jsonb_build_object(
        'case',item-'id'-'title'-'override','rule',rule,'quiet',case when item->'allowDuringQuiet'='true'::jsonb then null else state->'quiet' end,
        'digestAt',case when rule->>'mode'='digest' then state->'digestAt' else null end
      )::text,'UTF8')),'hex');
      previous:=pilot.admissions->item_id;
      -- A later private test must acquire a fresh case opt-in; re-saving an old enabled case cannot enroll it.
      if previous is null and exists(select 1 from jsonb_array_elements(old_cases) prior_case
        where prior_case->>'id'=item_id and prior_case->'phone'='true'::jsonb) then continue;end if;
      admitted:=admitted||jsonb_build_object(item_id,case when previous->>'signature'=signature then previous
        else jsonb_build_object('signature',signature,'since',at_time) end);
    end loop;
  end if;
  if pilot.admissions is distinct from admitted then update dlkt_info_private.reminder_push_pilot set admissions=admitted where singleton;end if;
  return null;
end $$;
revoke all on function dlkt_info_private.reminder_push_track_changes() from public, anon, authenticated, service_role;
create trigger dlkt_info_reminder_push_changes after insert or update or delete on public.dlkt_info_user_memory
  for each row execute function dlkt_info_private.reminder_push_track_changes();

create function public.dlkt_info_reminder_push(p_op text, p_owner uuid, p_input jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  supplied text;
  pilot dlkt_info_private.reminder_push_pilot%rowtype;
  dev dlkt_info_private.reminder_push_devices%rowtype;
  device_id uuid;
  book jsonb;
  profile jsonb;
  due_time timestamptz;
  snapshot_hash text;
  affected integer;
begin
  supplied := coalesce(nullif(current_setting('request.headers', true),'')::jsonb->>'x-dlkt-reminder-push','');
  if supplied !~ '^[A-Za-z0-9_-]{43}$' then raise exception using errcode='42501',message='PUSH_DENIED'; end if;
  -- Serialize mutations/dispatch claims for this pilot (at most five devices).
  select * into pilot from dlkt_info_private.reminder_push_pilot where singleton for update;
  if not found and p_op='revoke' and auth.uid()=p_owner then return 'false';end if;
  if not found or pilot.owner_id <> p_owner or p_owner is null
    or pilot.key_hash <> encode(sha256(convert_to(supplied,'UTF8')),'hex') then
    raise exception using errcode='42501',message='PUSH_DENIED';
  end if;
  if p_op in ('status','subscribe','revoke') then
    if auth.uid() is distinct from p_owner then raise exception using errcode='42501',message='PUSH_OWNER_DENIED';end if;
  elsif auth.uid() is not null then raise exception using errcode='42501',message='PUSH_WORKER_DENIED';end if;
  if p_op not in ('revoke','finish') and (not pilot.enabled or clock_timestamp()<pilot.started_at
        or (pilot.armed_at is null and clock_timestamp()>=pilot.started_at+interval '7 days')
        or clock_timestamp()>=pilot.ends_at or pilot.reserved_count>=5
        or (p_op<>'reserve' and pilot.tick_count>=6)) then
    if p_op='status' then return to_jsonb('ended'::text);end if;
    if p_op in ('snapshot','reserve') then return 'null';end if;
    raise exception using errcode='55000',message='PUSH_PILOT_WINDOW_CLOSED';
  end if;
  if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>6600 then
    raise exception using errcode='22023',message='PUSH_INPUT_INVALID';
  end if;

  if p_op in ('status','subscribe','revoke') then
    device_id := (p_input->>'id')::uuid;
    select * into dev from dlkt_info_private.reminder_push_devices d where d.id=device_id and d.owner_id=p_owner;
    if p_op in ('status','subscribe') and pilot.armed_at is not null and pilot.last_tick<clock_timestamp()-interval '150 seconds' then
      raise exception using errcode='55000',message='PUSH_SCHEDULER_STALE';
    end if;
    if p_op='status' then return to_jsonb(dev.id is not null); end if;
    if device_id is null then raise exception using errcode='22023',message='PUSH_DEVICE_INVALID'; end if;
    if p_op='revoke' then
      delete from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner and d.id=device_id;
      return 'false';
    end if;
    if pilot.first_enrolled_at is null then
      update dlkt_info_private.reminder_push_pilot set first_enrolled_at=clock_timestamp() where singleton;
    end if;
    if dev.id is null and (select count(*) from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner and d.endpoint_hash<>p_input->>'hash')>=5 then
      raise exception using errcode='23514',message='PUSH_DEVICE_LIMIT';
    end if;
    -- Re-enrolment after clearing browser storage never delivers twice to the same destination.
    delete from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner and d.id<>device_id and d.endpoint_hash=p_input->>'hash';
    insert into dlkt_info_private.reminder_push_devices as d(id,owner_id,endpoint_hash,binding_hash,sealed,timezone)
      values (device_id,p_owner,p_input->>'hash',p_input->>'binding',p_input->>'sealed',p_input->>'timezone')
      on conflict (id) do update set endpoint_hash=excluded.endpoint_hash,binding_hash=excluded.binding_hash,sealed=excluded.sealed,timezone=excluded.timezone,
        version=case when d.binding_hash=excluded.binding_hash and d.endpoint_hash=excluded.endpoint_hash and d.timezone=excluded.timezone then d.version else gen_random_uuid() end,
        enabled_at=case when d.binding_hash=excluded.binding_hash and d.endpoint_hash=excluded.endpoint_hash then d.enabled_at else clock_timestamp() end
      where d.owner_id=excluded.owner_id;
    if not found then raise exception using errcode='42501',message='PUSH_DEVICE_DENIED'; end if;
    return 'true';
  end if;

  if p_op='snapshot' then
    if pilot.first_enrolled_at is null or not exists(select 1 from dlkt_info_private.reminder_push_devices where owner_id=p_owner) then
      return to_jsonb('awaiting-enrollment'::text);
    end if;
    -- A signed, post-enrollment operator request alone starts the one-time clock.
    due_time:=coalesce(pilot.armed_at,clock_timestamp());
    update dlkt_info_private.reminder_push_pilot set last_tick=clock_timestamp(), armed_at=due_time,
      ends_at=due_time+interval '5 minutes',tick_count=tick_count+1 where singleton;
  end if;
  if p_op='reserve' and (pilot.last_tick is null or pilot.last_tick<clock_timestamp()-interval '150 seconds' or pilot.first_enrolled_at is null) then return 'null';end if;
  if p_op in ('snapshot','reserve') then
    select state into book from public.dlkt_info_user_memory
      where owner_id=p_owner and memory_key='wallet-reminders-v1' and memory_type='preference';
    if book is null then return 'null'; end if;
    select state into profile from public.dlkt_info_user_memory
      where owner_id=p_owner and memory_key='wallet-profile-v1' and memory_type='preference';
    snapshot_hash:=encode(sha256(convert_to(book::text||'|'||coalesce((profile->'value'->'timezone')::text,''),'UTF8')),'hex');
    if p_op='snapshot' then
      return jsonb_build_object('book',book->'value','revision',book->>'revision','admissions',pilot.admissions,'zoneSince',pilot.zone_since,'hash',snapshot_hash,
        'profileRevision',profile->>'revision','timezone',profile->'value'->>'timezone',
        'devices',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'version',d.version,'since',d.enabled_at,'timezone',d.timezone)),'[]') from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner));
    end if;
    due_time := (p_input->>'at')::timestamptz;
    if due_time is null or not isfinite(due_time) or due_time>clock_timestamp() or due_time<clock_timestamp()-interval '90 seconds'
       or due_time<coalesce(pilot.zone_since,'-infinity'::timestamptz) or (profile->'value'->>'timezone') is distinct from (p_input->>'timezone')
       or jsonb_typeof(p_input->'admissions') is distinct from 'object' then return 'null'; end if;
    if not exists(
      select 1 from jsonb_each(p_input->'admissions') entry
        where pilot.admissions->entry.key=entry.value and (entry.value->>'since')::timestamptz<=due_time
    ) then return 'null';end if;
    select * into dev from dlkt_info_private.reminder_push_devices d where d.id=(p_input->>'id')::uuid and d.owner_id=p_owner
      and d.version=(p_input->>'version')::uuid and d.enabled_at<=due_time;
    if not found then return 'null'; end if;
    insert into dlkt_info_private.reminder_push_receipts(device_id,tag,due_at,device_version)
      values(dev.id,p_input->>'tag',due_time,dev.version) on conflict do nothing;
    if not found then return 'null'; end if;
    update dlkt_info_private.reminder_push_pilot set reserved_count=reserved_count+1 where singleton;
    return to_jsonb(dev.sealed);
  end if;
  if p_op='finish' then
    update dlkt_info_private.reminder_push_receipts r set status=p_input->>'status'
      where r.device_id=(p_input->>'id')::uuid and r.tag=p_input->>'tag' and r.device_version=(p_input->>'version')::uuid
      and r.status='reserved' and (p_input->>'status') in ('accepted','expired','rejected','unknown');
    get diagnostics affected=row_count;
    if affected=1 and p_input->>'status'='expired' then
      delete from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner
        and d.id=(p_input->>'id')::uuid and d.version=(p_input->>'version')::uuid;
    end if;
    return to_jsonb(affected=1);
  end if;
  raise exception using errcode='22023',message='PUSH_OPERATION_INVALID';
end $$;
revoke all on function public.dlkt_info_reminder_push(text,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.dlkt_info_reminder_push(text,uuid,jsonb) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.dlkt_info_read_database_readiness()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'dlkt_info_private', 'auth'
 SET jit TO 'off'
AS $function$
declare
  v_required_relations text[] := array[
    'dlkt_info_private.briefing_card_claims',
    'dlkt_info_private.claim_evidence',
    'dlkt_info_private.claims',
    'dlkt_info_private.delivery_endpoint_secrets',
    'dlkt_info_private.delivery_outbox',
    'dlkt_info_private.entities',
    'dlkt_info_private.internal_delta_jobs',
    'dlkt_info_private.internal_delta_review_events',
    'dlkt_info_private.internal_delta_trial_card_claims',
    'dlkt_info_private.internal_delta_trial_cards',
    'dlkt_info_private.internal_delta_trials',
    'dlkt_info_private.source_acquisition_events',
    'dlkt_info_private.source_acquisition_state',
    'dlkt_info_private.source_claim_batch_items',
    'dlkt_info_private.source_claim_batches',
    'dlkt_info_private.source_registry',
    'dlkt_info_private.system_identity',
    'public.dlkt_info_briefing_cards',
    'public.dlkt_info_briefing_events',
    'public.dlkt_info_briefing_runs',
    'public.dlkt_info_briefing_targets',
    'public.dlkt_info_briefings',
    'public.dlkt_info_delivery_endpoints',
    'public.dlkt_info_delivery_receipts',
    'public.dlkt_info_interest_rules',
    'public.dlkt_info_profiles',
    'public.dlkt_info_user_memory',
    'dlkt_info_private.share_archive_writer',
    'public.dlkt_info_shared_cards',
    'public.dlkt_info_news_candidates',
    'dlkt_info_private.public_refresh_state',
    'dlkt_info_private.public_refresh_runs',
    'dlkt_info_private.news_corpus_epochs',
    'dlkt_info_private.news_history_rights',
    'dlkt_info_private.news_history_receipts',
    'dlkt_info_private.news_history_latest',
    'dlkt_info_private.news_history_worker_key',
    'dlkt_info_private.reminder_push_pilot',
    'dlkt_info_private.reminder_push_devices',
    'dlkt_info_private.reminder_push_receipts'
  ]::text[];
  v_private_relations text[] := array[
    'dlkt_info_private.briefing_card_claims',
    'dlkt_info_private.claim_evidence',
    'dlkt_info_private.claims',
    'dlkt_info_private.delivery_endpoint_secrets',
    'dlkt_info_private.delivery_outbox',
    'dlkt_info_private.entities',
    'dlkt_info_private.internal_delta_jobs',
    'dlkt_info_private.internal_delta_review_events',
    'dlkt_info_private.internal_delta_trial_card_claims',
    'dlkt_info_private.internal_delta_trial_cards',
    'dlkt_info_private.internal_delta_trials',
    'dlkt_info_private.source_acquisition_events',
    'dlkt_info_private.source_acquisition_state',
    'dlkt_info_private.source_claim_batch_items',
    'dlkt_info_private.source_claim_batches',
    'dlkt_info_private.source_registry',
    'dlkt_info_private.system_identity',
    'dlkt_info_private.share_archive_writer',
    'dlkt_info_private.public_refresh_state',
    'dlkt_info_private.public_refresh_runs',
    'dlkt_info_private.news_corpus_epochs',
    'dlkt_info_private.news_history_rights',
    'dlkt_info_private.news_history_receipts',
    'dlkt_info_private.news_history_latest',
    'dlkt_info_private.news_history_worker_key',
    'dlkt_info_private.reminder_push_pilot',
    'dlkt_info_private.reminder_push_devices',
    'dlkt_info_private.reminder_push_receipts'
  ]::text[];
  v_required_functions text[] := array[
    'dlkt_info_private.append_event(uuid, uuid, text, text, text, jsonb)',
    'dlkt_info_private.clean_error_detail(text)',
    'dlkt_info_private.enqueue_internal_delta_job()',
    'dlkt_info_private.ensure_default_web_target()',
    'dlkt_info_private.handle_new_user()',
    'dlkt_info_private.hash_text(text)',
    'dlkt_info_private.internal_claim_payload(uuid)',
    'dlkt_info_private.is_sha256(text)',
    'dlkt_info_private.is_valid_channels(text[])',
    'dlkt_info_private.is_valid_iso_weekdays(smallint[])',
    'dlkt_info_private.is_valid_text_collection(text[], integer, integer)',
    'dlkt_info_private.is_valid_text_set(text[], integer, integer)',
    'dlkt_info_private.is_valid_timezone(text)',
    'dlkt_info_private.prevent_mutation()',
    'dlkt_info_private.protect_briefing_system_fields()',
    'dlkt_info_private.protect_endpoint_system_fields()',
    'dlkt_info_private.protect_profile_system_fields()',
    'dlkt_info_private.require_service_role()',
    'dlkt_info_private.set_briefing_schedule()',
    'dlkt_info_private.set_card_owner()',
    'dlkt_info_private.set_receipt_owner()',
    'dlkt_info_private.set_run_owner()',
    'dlkt_info_private.touch_updated_at()',
    'dlkt_info_private.validate_briefing_target()',
    'public.dlkt_info_claim_delivery_jobs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_due_briefings(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_internal_delta_jobs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_queued_runs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_commit_source_acquisition(text, uuid, text, integer, jsonb, text, text, text, boolean, jsonb, timestamp with time zone)',
    'public.dlkt_info_complete_internal_delta_trial(uuid, text, text, text, text, text, timestamp with time zone, timestamp with time zone, text, jsonb, jsonb, timestamp with time zone)',
    'public.dlkt_info_complete_source_acquisition(text, uuid, text, text, integer, jsonb, text, text, text, text, timestamp with time zone)',
    'public.dlkt_info_fail_internal_delta_job(uuid, text, text, timestamp with time zone, timestamp with time zone)',
    'public.dlkt_info_finalize_run(uuid, text, jsonb, text, text, text, timestamp with time zone)',
    'public.dlkt_info_next_delivery_at(text, time without time zone, smallint[], timestamp with time zone)',
    'public.dlkt_info_read_companion_configuration()',
    'public.dlkt_info_read_database_readiness()',
    'public.dlkt_info_read_internal_delta_review_queue(integer)',
    'public.dlkt_info_read_source_acquisition(text)',
    'public.dlkt_info_read_system_identity()',
    'public.dlkt_info_record_delivery_attempt(uuid, text, boolean, text, text, timestamp with time zone, jsonb, timestamp with time zone)',
    'public.dlkt_info_recover_expired_leases(timestamp with time zone)',
    'public.dlkt_info_reserve_source_acquisition(text, text, timestamp with time zone, integer)',
    'public.dlkt_info_review_internal_delta_card(uuid, text, text, text, timestamp with time zone)',
    'public.dlkt_info_save_companion_configuration(uuid, text[], text[], text, time without time zone, integer, text, boolean, text, text, text, integer, integer, boolean)',
    'public.dlkt_info_verify_delivery_endpoint(uuid, text, timestamp with time zone)',
    'dlkt_info_private.share_archive_content(jsonb)',
    'dlkt_info_private.valid_share_archive_card(jsonb)',
    'dlkt_info_private.prevent_share_archive_mutation()',
    'public.dlkt_info_capture_shared_card(jsonb, timestamp with time zone, timestamp with time zone, boolean)',
    'dlkt_info_private.valid_news_candidate_publisher(text, text)',
    'dlkt_info_private.valid_news_candidate(jsonb, timestamp with time zone)',
    'public.dlkt_info_upsert_news_candidates(jsonb)',
    'dlkt_info_private.require_public_refresh_writer()',
    'dlkt_info_private.valid_public_refresh_snapshot(jsonb, timestamp with time zone)',
    'public.dlkt_info_read_public_snapshot()',
    'public.dlkt_info_claim_public_refresh(uuid, jsonb)',
    'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)',
    'public.dlkt_info_fail_public_refresh(uuid, bigint, text)',
    'dlkt_info_private.valid_news_diagnostics(jsonb, timestamp with time zone)',
    'dlkt_info_private.news_fold(text)',
    'dlkt_info_private.news_local_anchors(text, text)',
    'dlkt_info_private.valid_news_local_article(jsonb, jsonb, timestamp with time zone)',
    'dlkt_info_private.valid_news_corpus(jsonb, timestamp with time zone)',
    'dlkt_info_private.publish_news_corpus(bigint, bigint, timestamp with time zone)',
    'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)',
    'public.dlkt_info_read_news_corpus(bigint)',
    'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)',
    'dlkt_info_private.history_canonical(jsonb)',
    'dlkt_info_private.history_digest(jsonb)',
    'dlkt_info_private.history_exact(jsonb, text[])',
    'dlkt_info_private.history_stamp(text)',
    'dlkt_info_private.history_purge()',
    'dlkt_info_private.history_capture(jsonb)',
    'dlkt_info_private.history_page(date, text, text, integer, timestamp with time zone, text)',
    'dlkt_info_private.history_pending_epochs(integer)',
    'dlkt_info_private.history_require_worker()',
    'dlkt_info_private.history_worker_pending(integer)',
    'dlkt_info_private.history_worker_epoch(bigint)',
    'dlkt_info_private.history_worker_capture(jsonb)',
    'dlkt_info_private.history_worker_purge()',
    'public.dlkt_info_history_pending(integer)',
    'public.dlkt_info_history_epoch(bigint)',
    'public.dlkt_info_history_capture(jsonb)',
    'public.dlkt_info_history_purge()',
    'public.dlkt_info_reminder_push(text, uuid, jsonb)',
    'dlkt_info_private.reminder_push_track_changes()'
  ]::text[];
  v_public_functions text[] := array[
    'public.dlkt_info_claim_delivery_jobs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_due_briefings(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_internal_delta_jobs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_queued_runs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_commit_source_acquisition(text, uuid, text, integer, jsonb, text, text, text, boolean, jsonb, timestamp with time zone)',
    'public.dlkt_info_complete_internal_delta_trial(uuid, text, text, text, text, text, timestamp with time zone, timestamp with time zone, text, jsonb, jsonb, timestamp with time zone)',
    'public.dlkt_info_complete_source_acquisition(text, uuid, text, text, integer, jsonb, text, text, text, text, timestamp with time zone)',
    'public.dlkt_info_fail_internal_delta_job(uuid, text, text, timestamp with time zone, timestamp with time zone)',
    'public.dlkt_info_finalize_run(uuid, text, jsonb, text, text, text, timestamp with time zone)',
    'public.dlkt_info_next_delivery_at(text, time without time zone, smallint[], timestamp with time zone)',
    'public.dlkt_info_read_companion_configuration()',
    'public.dlkt_info_read_database_readiness()',
    'public.dlkt_info_read_internal_delta_review_queue(integer)',
    'public.dlkt_info_read_source_acquisition(text)',
    'public.dlkt_info_read_system_identity()',
    'public.dlkt_info_record_delivery_attempt(uuid, text, boolean, text, text, timestamp with time zone, jsonb, timestamp with time zone)',
    'public.dlkt_info_recover_expired_leases(timestamp with time zone)',
    'public.dlkt_info_reserve_source_acquisition(text, text, timestamp with time zone, integer)',
    'public.dlkt_info_review_internal_delta_card(uuid, text, text, text, timestamp with time zone)',
    'public.dlkt_info_save_companion_configuration(uuid, text[], text[], text, time without time zone, integer, text, boolean, text, text, text, integer, integer, boolean)',
    'public.dlkt_info_verify_delivery_endpoint(uuid, text, timestamp with time zone)',
    'public.dlkt_info_capture_shared_card(jsonb, timestamp with time zone, timestamp with time zone, boolean)',
    'public.dlkt_info_upsert_news_candidates(jsonb)',
    'public.dlkt_info_read_public_snapshot()',
    'public.dlkt_info_claim_public_refresh(uuid, jsonb)',
    'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)',
    'public.dlkt_info_fail_public_refresh(uuid, bigint, text)',
    'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)',
    'public.dlkt_info_read_news_corpus(bigint)',
    'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)',
    'public.dlkt_info_history_pending(integer)',
    'public.dlkt_info_history_epoch(bigint)',
    'public.dlkt_info_history_capture(jsonb)',
    'public.dlkt_info_history_purge()',
    'public.dlkt_info_reminder_push(text, uuid, jsonb)'
  ]::text[];
  v_private_functions text[] := array[
    'dlkt_info_private.append_event(uuid, uuid, text, text, text, jsonb)',
    'dlkt_info_private.clean_error_detail(text)',
    'dlkt_info_private.enqueue_internal_delta_job()',
    'dlkt_info_private.ensure_default_web_target()',
    'dlkt_info_private.handle_new_user()',
    'dlkt_info_private.hash_text(text)',
    'dlkt_info_private.internal_claim_payload(uuid)',
    'dlkt_info_private.is_sha256(text)',
    'dlkt_info_private.is_valid_channels(text[])',
    'dlkt_info_private.is_valid_iso_weekdays(smallint[])',
    'dlkt_info_private.is_valid_text_collection(text[], integer, integer)',
    'dlkt_info_private.is_valid_text_set(text[], integer, integer)',
    'dlkt_info_private.is_valid_timezone(text)',
    'dlkt_info_private.prevent_mutation()',
    'dlkt_info_private.protect_briefing_system_fields()',
    'dlkt_info_private.protect_endpoint_system_fields()',
    'dlkt_info_private.protect_profile_system_fields()',
    'dlkt_info_private.require_service_role()',
    'dlkt_info_private.set_briefing_schedule()',
    'dlkt_info_private.set_card_owner()',
    'dlkt_info_private.set_receipt_owner()',
    'dlkt_info_private.set_run_owner()',
    'dlkt_info_private.touch_updated_at()',
    'dlkt_info_private.validate_briefing_target()',
    'dlkt_info_private.share_archive_content(jsonb)',
    'dlkt_info_private.valid_share_archive_card(jsonb)',
    'dlkt_info_private.prevent_share_archive_mutation()',
    'dlkt_info_private.valid_news_candidate_publisher(text, text)',
    'dlkt_info_private.valid_news_candidate(jsonb, timestamp with time zone)',
    'dlkt_info_private.require_public_refresh_writer()',
    'dlkt_info_private.valid_public_refresh_snapshot(jsonb, timestamp with time zone)',
    'dlkt_info_private.valid_news_diagnostics(jsonb, timestamp with time zone)',
    'dlkt_info_private.news_fold(text)',
    'dlkt_info_private.news_local_anchors(text, text)',
    'dlkt_info_private.valid_news_local_article(jsonb, jsonb, timestamp with time zone)',
    'dlkt_info_private.valid_news_corpus(jsonb, timestamp with time zone)',
    'dlkt_info_private.publish_news_corpus(bigint, bigint, timestamp with time zone)',
    'dlkt_info_private.history_canonical(jsonb)',
    'dlkt_info_private.history_digest(jsonb)',
    'dlkt_info_private.history_exact(jsonb, text[])',
    'dlkt_info_private.history_stamp(text)',
    'dlkt_info_private.history_purge()',
    'dlkt_info_private.history_capture(jsonb)',
    'dlkt_info_private.history_page(date, text, text, integer, timestamp with time zone, text)',
    'dlkt_info_private.history_pending_epochs(integer)',
    'dlkt_info_private.history_require_worker()',
    'dlkt_info_private.history_worker_pending(integer)',
    'dlkt_info_private.history_worker_epoch(bigint)',
    'dlkt_info_private.history_worker_capture(jsonb)',
    'dlkt_info_private.history_worker_purge()',
    'dlkt_info_private.reminder_push_track_changes()'
  ]::text[];
  v_required_rls text[] := array[
    'dlkt_info_private.internal_delta_jobs',
    'dlkt_info_private.internal_delta_review_events',
    'dlkt_info_private.internal_delta_trial_card_claims',
    'dlkt_info_private.internal_delta_trial_cards',
    'dlkt_info_private.internal_delta_trials',
    'public.dlkt_info_briefing_cards',
    'public.dlkt_info_briefing_events',
    'public.dlkt_info_briefing_runs',
    'public.dlkt_info_briefing_targets',
    'public.dlkt_info_briefings',
    'public.dlkt_info_delivery_endpoints',
    'public.dlkt_info_delivery_receipts',
    'public.dlkt_info_interest_rules',
    'public.dlkt_info_profiles',
    'public.dlkt_info_user_memory',
    'dlkt_info_private.share_archive_writer',
    'public.dlkt_info_shared_cards',
    'public.dlkt_info_news_candidates',
    'dlkt_info_private.public_refresh_state',
    'dlkt_info_private.public_refresh_runs',
    'dlkt_info_private.news_corpus_epochs',
    'dlkt_info_private.news_history_rights',
    'dlkt_info_private.news_history_receipts',
    'dlkt_info_private.news_history_latest',
    'dlkt_info_private.news_history_worker_key',
    'dlkt_info_private.reminder_push_pilot',
    'dlkt_info_private.reminder_push_devices',
    'dlkt_info_private.reminder_push_receipts'
  ]::text[];
  v_required_policies text[] := array[
    'public.dlkt_info_briefing_cards.dlkt_info_briefing_cards_select_own:SELECT:authenticated',
    'public.dlkt_info_briefing_events.dlkt_info_briefing_events_select_own:SELECT:authenticated',
    'public.dlkt_info_briefing_runs.dlkt_info_briefing_runs_select_own:SELECT:authenticated',
    'public.dlkt_info_briefing_targets.dlkt_info_briefing_targets_delete_own:DELETE:authenticated',
    'public.dlkt_info_briefing_targets.dlkt_info_briefing_targets_insert_own:INSERT:authenticated',
    'public.dlkt_info_briefing_targets.dlkt_info_briefing_targets_select_own:SELECT:authenticated',
    'public.dlkt_info_briefing_targets.dlkt_info_briefing_targets_update_own:UPDATE:authenticated',
    'public.dlkt_info_briefings.dlkt_info_briefings_delete_own:DELETE:authenticated',
    'public.dlkt_info_briefings.dlkt_info_briefings_insert_own:INSERT:authenticated',
    'public.dlkt_info_briefings.dlkt_info_briefings_select_own:SELECT:authenticated',
    'public.dlkt_info_briefings.dlkt_info_briefings_update_own:UPDATE:authenticated',
    'public.dlkt_info_delivery_endpoints.dlkt_info_delivery_endpoints_delete_own:DELETE:authenticated',
    'public.dlkt_info_delivery_endpoints.dlkt_info_delivery_endpoints_insert_own:INSERT:authenticated',
    'public.dlkt_info_delivery_endpoints.dlkt_info_delivery_endpoints_select_own:SELECT:authenticated',
    'public.dlkt_info_delivery_endpoints.dlkt_info_delivery_endpoints_update_own:UPDATE:authenticated',
    'public.dlkt_info_delivery_receipts.dlkt_info_delivery_receipts_select_own:SELECT:authenticated',
    'public.dlkt_info_interest_rules.dlkt_info_interest_rules_delete_own:DELETE:authenticated',
    'public.dlkt_info_interest_rules.dlkt_info_interest_rules_insert_own:INSERT:authenticated',
    'public.dlkt_info_interest_rules.dlkt_info_interest_rules_select_own:SELECT:authenticated',
    'public.dlkt_info_interest_rules.dlkt_info_interest_rules_update_own:UPDATE:authenticated',
    'public.dlkt_info_profiles.dlkt_info_profiles_insert_own:INSERT:authenticated',
    'public.dlkt_info_profiles.dlkt_info_profiles_select_own:SELECT:authenticated',
    'public.dlkt_info_profiles.dlkt_info_profiles_update_own:UPDATE:authenticated',
    'public.dlkt_info_user_memory.dlkt_info_user_memory_delete_own:DELETE:authenticated',
    'public.dlkt_info_user_memory.dlkt_info_user_memory_insert_own:INSERT:authenticated',
    'public.dlkt_info_user_memory.dlkt_info_user_memory_select_own:SELECT:authenticated',
    'public.dlkt_info_user_memory.dlkt_info_user_memory_update_own:UPDATE:authenticated',
    'public.dlkt_info_shared_cards.dlkt_info_shared_cards_public_read:SELECT:anon,authenticated,service_role',
    'public.dlkt_info_news_candidates.dlkt_info_news_candidates_public_read:SELECT:anon,authenticated,service_role'
  ]::text[];
  v_required_triggers text[] := array[
    'auth.users.on_auth_user_created_dlkt_info',
    'dlkt_info_private.briefing_card_claims.dlkt_info_card_claims_append_only',
    'dlkt_info_private.claim_evidence.dlkt_info_claim_evidence_append_only',
    'dlkt_info_private.claims.dlkt_info_claims_append_only',
    'dlkt_info_private.delivery_endpoint_secrets.dlkt_info_delivery_endpoint_secrets_touch',
    'dlkt_info_private.entities.dlkt_info_entities_touch',
    'dlkt_info_private.internal_delta_jobs.dlkt_info_internal_delta_jobs_touch',
    'dlkt_info_private.internal_delta_review_events.dlkt_info_internal_delta_review_events_immutable',
    'dlkt_info_private.internal_delta_trial_card_claims.dlkt_info_internal_delta_trial_card_claims_immutable',
    'dlkt_info_private.internal_delta_trials.dlkt_info_internal_delta_trials_touch',
    'dlkt_info_private.source_acquisition_events.dlkt_info_source_acquisition_events_immutable',
    'dlkt_info_private.source_acquisition_state.dlkt_info_source_acquisition_state_touch',
    'dlkt_info_private.source_claim_batch_items.dlkt_info_source_claim_batch_items_immutable',
    'dlkt_info_private.source_claim_batches.dlkt_info_source_claim_batches_enqueue_internal_delta',
    'dlkt_info_private.source_claim_batches.dlkt_info_source_claim_batches_immutable',
    'public.dlkt_info_briefing_cards.dlkt_info_briefing_cards_append_only',
    'public.dlkt_info_briefing_cards.dlkt_info_briefing_cards_owner',
    'public.dlkt_info_briefing_events.dlkt_info_briefing_events_append_only',
    'public.dlkt_info_briefing_runs.dlkt_info_briefing_runs_owner',
    'public.dlkt_info_briefing_targets.dlkt_info_briefing_targets_touch',
    'public.dlkt_info_briefing_targets.dlkt_info_briefing_targets_validate',
    'public.dlkt_info_briefings.dlkt_info_briefings_default_web_target',
    'public.dlkt_info_briefings.dlkt_info_briefings_protect_system_fields',
    'public.dlkt_info_briefings.dlkt_info_briefings_schedule',
    'public.dlkt_info_delivery_endpoints.dlkt_info_delivery_endpoints_protect_system_fields',
    'public.dlkt_info_delivery_endpoints.dlkt_info_delivery_endpoints_touch',
    'public.dlkt_info_delivery_receipts.dlkt_info_delivery_receipts_append_only',
    'public.dlkt_info_delivery_receipts.dlkt_info_delivery_receipts_owner',
    'public.dlkt_info_interest_rules.dlkt_info_interest_rules_touch',
    'public.dlkt_info_profiles.dlkt_info_profiles_protect_system_fields',
    'public.dlkt_info_profiles.dlkt_info_profiles_touch',
    'public.dlkt_info_user_memory.dlkt_info_user_memory_touch',
    'public.dlkt_info_shared_cards.dlkt_info_shared_cards_immutable',
    'public.dlkt_info_shared_cards.dlkt_info_shared_cards_no_truncate',
    'public.dlkt_info_user_memory.dlkt_info_reminder_push_changes'
  ]::text[];
  v_public_anon_functions text[] := array[
    'public.dlkt_info_read_database_readiness()',
    'public.dlkt_info_read_system_identity()',
    'public.dlkt_info_capture_shared_card(jsonb, timestamp with time zone, timestamp with time zone, boolean)',
    'public.dlkt_info_upsert_news_candidates(jsonb)',
    'public.dlkt_info_read_public_snapshot()',
    'public.dlkt_info_claim_public_refresh(uuid, jsonb)',
    'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)',
    'public.dlkt_info_fail_public_refresh(uuid, bigint, text)',
    'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)',
    'public.dlkt_info_read_news_corpus(bigint)',
    'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)',
    'public.dlkt_info_history_pending(integer)',
    'public.dlkt_info_history_epoch(bigint)',
    'public.dlkt_info_history_capture(jsonb)',
    'public.dlkt_info_history_purge()',
    'public.dlkt_info_reminder_push(text, uuid, jsonb)'
  ]::text[];
  v_public_authenticated_functions text[] := array[
    'public.dlkt_info_next_delivery_at(text, time without time zone, smallint[], timestamp with time zone)',
    'public.dlkt_info_read_companion_configuration()',
    'public.dlkt_info_read_database_readiness()',
    'public.dlkt_info_read_system_identity()',
    'public.dlkt_info_save_companion_configuration(uuid, text[], text[], text, time without time zone, integer, text, boolean, text, text, text, integer, integer, boolean)',
    'public.dlkt_info_capture_shared_card(jsonb, timestamp with time zone, timestamp with time zone, boolean)',
    'public.dlkt_info_upsert_news_candidates(jsonb)',
    'public.dlkt_info_read_public_snapshot()',
    'public.dlkt_info_claim_public_refresh(uuid, jsonb)',
    'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)',
    'public.dlkt_info_fail_public_refresh(uuid, bigint, text)',
    'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)',
    'public.dlkt_info_read_news_corpus(bigint)',
    'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)',
    'public.dlkt_info_reminder_push(text, uuid, jsonb)'
  ]::text[];
  v_public_service_functions text[] := array[
    'public.dlkt_info_claim_delivery_jobs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_due_briefings(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_internal_delta_jobs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_queued_runs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_commit_source_acquisition(text, uuid, text, integer, jsonb, text, text, text, boolean, jsonb, timestamp with time zone)',
    'public.dlkt_info_complete_internal_delta_trial(uuid, text, text, text, text, text, timestamp with time zone, timestamp with time zone, text, jsonb, jsonb, timestamp with time zone)',
    'public.dlkt_info_complete_source_acquisition(text, uuid, text, text, integer, jsonb, text, text, text, text, timestamp with time zone)',
    'public.dlkt_info_fail_internal_delta_job(uuid, text, text, timestamp with time zone, timestamp with time zone)',
    'public.dlkt_info_finalize_run(uuid, text, jsonb, text, text, text, timestamp with time zone)',
    'public.dlkt_info_next_delivery_at(text, time without time zone, smallint[], timestamp with time zone)',
    'public.dlkt_info_read_companion_configuration()',
    'public.dlkt_info_read_database_readiness()',
    'public.dlkt_info_read_internal_delta_review_queue(integer)',
    'public.dlkt_info_read_source_acquisition(text)',
    'public.dlkt_info_read_system_identity()',
    'public.dlkt_info_record_delivery_attempt(uuid, text, boolean, text, text, timestamp with time zone, jsonb, timestamp with time zone)',
    'public.dlkt_info_recover_expired_leases(timestamp with time zone)',
    'public.dlkt_info_reserve_source_acquisition(text, text, timestamp with time zone, integer)',
    'public.dlkt_info_review_internal_delta_card(uuid, text, text, text, timestamp with time zone)',
    'public.dlkt_info_save_companion_configuration(uuid, text[], text[], text, time without time zone, integer, text, boolean, text, text, text, integer, integer, boolean)',
    'public.dlkt_info_verify_delivery_endpoint(uuid, text, timestamp with time zone)',
    'public.dlkt_info_capture_shared_card(jsonb, timestamp with time zone, timestamp with time zone, boolean)',
    'public.dlkt_info_upsert_news_candidates(jsonb)',
    'public.dlkt_info_read_public_snapshot()',
    'public.dlkt_info_claim_public_refresh(uuid, jsonb)',
    'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)',
    'public.dlkt_info_fail_public_refresh(uuid, bigint, text)',
    'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)',
    'public.dlkt_info_read_news_corpus(bigint)',
    'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)'
  ]::text[];
  -- Exact machine-only private capability exceptions; anon still has no schema USAGE.
  v_private_anon_functions text[] := array['dlkt_info_private.history_worker_pending(integer)','dlkt_info_private.history_worker_epoch(bigint)','dlkt_info_private.history_worker_capture(jsonb)','dlkt_info_private.history_worker_purge()']::text[];
  v_private_authenticated_functions text[] := array[
    'dlkt_info_private.is_sha256(text)',
    'dlkt_info_private.is_valid_channels(text[])',
    'dlkt_info_private.is_valid_iso_weekdays(smallint[])',
    'dlkt_info_private.is_valid_text_collection(text[], integer, integer)',
    'dlkt_info_private.is_valid_text_set(text[], integer, integer)',
    'dlkt_info_private.is_valid_timezone(text)'
  ]::text[];
  v_private_service_functions text[] := array[
    'dlkt_info_private.append_event(uuid, uuid, text, text, text, jsonb)',
    'dlkt_info_private.clean_error_detail(text)',
    'dlkt_info_private.enqueue_internal_delta_job()',
    'dlkt_info_private.ensure_default_web_target()',
    'dlkt_info_private.handle_new_user()',
    'dlkt_info_private.hash_text(text)',
    'dlkt_info_private.internal_claim_payload(uuid)',
    'dlkt_info_private.is_sha256(text)',
    'dlkt_info_private.is_valid_channels(text[])',
    'dlkt_info_private.is_valid_iso_weekdays(smallint[])',
    'dlkt_info_private.is_valid_text_collection(text[], integer, integer)',
    'dlkt_info_private.is_valid_text_set(text[], integer, integer)',
    'dlkt_info_private.is_valid_timezone(text)',
    'dlkt_info_private.prevent_mutation()',
    'dlkt_info_private.protect_briefing_system_fields()',
    'dlkt_info_private.protect_endpoint_system_fields()',
    'dlkt_info_private.protect_profile_system_fields()',
    'dlkt_info_private.require_service_role()',
    'dlkt_info_private.set_briefing_schedule()',
    'dlkt_info_private.set_card_owner()',
    'dlkt_info_private.set_receipt_owner()',
    'dlkt_info_private.set_run_owner()',
    'dlkt_info_private.touch_updated_at()',
    'dlkt_info_private.validate_briefing_target()'
  ]::text[];
  v_public_definer_functions text[] := array[
    'public.dlkt_info_claim_delivery_jobs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_due_briefings(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_internal_delta_jobs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_claim_queued_runs(text, integer, timestamp with time zone, integer)',
    'public.dlkt_info_commit_source_acquisition(text, uuid, text, integer, jsonb, text, text, text, boolean, jsonb, timestamp with time zone)',
    'public.dlkt_info_complete_internal_delta_trial(uuid, text, text, text, text, text, timestamp with time zone, timestamp with time zone, text, jsonb, jsonb, timestamp with time zone)',
    'public.dlkt_info_complete_source_acquisition(text, uuid, text, text, integer, jsonb, text, text, text, text, timestamp with time zone)',
    'public.dlkt_info_fail_internal_delta_job(uuid, text, text, timestamp with time zone, timestamp with time zone)',
    'public.dlkt_info_finalize_run(uuid, text, jsonb, text, text, text, timestamp with time zone)',
    'public.dlkt_info_read_companion_configuration()',
    'public.dlkt_info_read_database_readiness()',
    'public.dlkt_info_read_internal_delta_review_queue(integer)',
    'public.dlkt_info_read_source_acquisition(text)',
    'public.dlkt_info_read_system_identity()',
    'public.dlkt_info_record_delivery_attempt(uuid, text, boolean, text, text, timestamp with time zone, jsonb, timestamp with time zone)',
    'public.dlkt_info_recover_expired_leases(timestamp with time zone)',
    'public.dlkt_info_reserve_source_acquisition(text, text, timestamp with time zone, integer)',
    'public.dlkt_info_review_internal_delta_card(uuid, text, text, text, timestamp with time zone)',
    'public.dlkt_info_save_companion_configuration(uuid, text[], text[], text, time without time zone, integer, text, boolean, text, text, text, integer, integer, boolean)',
    'public.dlkt_info_verify_delivery_endpoint(uuid, text, timestamp with time zone)',
    'public.dlkt_info_capture_shared_card(jsonb, timestamp with time zone, timestamp with time zone, boolean)',
    'public.dlkt_info_upsert_news_candidates(jsonb)',
    'public.dlkt_info_read_public_snapshot()',
    'public.dlkt_info_claim_public_refresh(uuid, jsonb)',
    'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)',
    'public.dlkt_info_fail_public_refresh(uuid, bigint, text)',
    'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)',
    'public.dlkt_info_read_news_corpus(bigint)',
    'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)',
    'public.dlkt_info_reminder_push(text, uuid, jsonb)'
  ]::text[];
  v_public_invoker_functions text[] := array[
    'public.dlkt_info_next_delivery_at(text, time without time zone, smallint[], timestamp with time zone)',
    'public.dlkt_info_history_pending(integer)',
    'public.dlkt_info_history_epoch(bigint)',
    'public.dlkt_info_history_capture(jsonb)',
    'public.dlkt_info_history_purge()'
  ]::text[];
  v_private_definer_functions text[] := array[
    'dlkt_info_private.append_event(uuid, uuid, text, text, text, jsonb)',
    'dlkt_info_private.enqueue_internal_delta_job()',
    'dlkt_info_private.ensure_default_web_target()',
    'dlkt_info_private.handle_new_user()',
    'dlkt_info_private.set_briefing_schedule()',
    'dlkt_info_private.set_card_owner()',
    'dlkt_info_private.set_receipt_owner()',
    'dlkt_info_private.set_run_owner()',
    'dlkt_info_private.validate_briefing_target()',
    'dlkt_info_private.history_worker_pending(integer)',
    'dlkt_info_private.history_worker_epoch(bigint)',
    'dlkt_info_private.history_worker_capture(jsonb)',
    'dlkt_info_private.history_worker_purge()',
    'dlkt_info_private.reminder_push_track_changes()'
  ]::text[];
  v_private_invoker_functions text[] := array[
    'dlkt_info_private.clean_error_detail(text)',
    'dlkt_info_private.hash_text(text)',
    'dlkt_info_private.internal_claim_payload(uuid)',
    'dlkt_info_private.is_sha256(text)',
    'dlkt_info_private.is_valid_channels(text[])',
    'dlkt_info_private.is_valid_iso_weekdays(smallint[])',
    'dlkt_info_private.is_valid_text_collection(text[], integer, integer)',
    'dlkt_info_private.is_valid_text_set(text[], integer, integer)',
    'dlkt_info_private.is_valid_timezone(text)',
    'dlkt_info_private.prevent_mutation()',
    'dlkt_info_private.protect_briefing_system_fields()',
    'dlkt_info_private.protect_endpoint_system_fields()',
    'dlkt_info_private.protect_profile_system_fields()',
    'dlkt_info_private.require_service_role()',
    'dlkt_info_private.touch_updated_at()',
    'dlkt_info_private.share_archive_content(jsonb)',
    'dlkt_info_private.valid_share_archive_card(jsonb)',
    'dlkt_info_private.prevent_share_archive_mutation()',
    'dlkt_info_private.valid_news_candidate_publisher(text, text)',
    'dlkt_info_private.valid_news_candidate(jsonb, timestamp with time zone)',
    'dlkt_info_private.require_public_refresh_writer()',
    'dlkt_info_private.valid_public_refresh_snapshot(jsonb, timestamp with time zone)',
    'dlkt_info_private.valid_news_diagnostics(jsonb, timestamp with time zone)',
    'dlkt_info_private.news_fold(text)',
    'dlkt_info_private.news_local_anchors(text, text)',
    'dlkt_info_private.valid_news_local_article(jsonb, jsonb, timestamp with time zone)',
    'dlkt_info_private.valid_news_corpus(jsonb, timestamp with time zone)',
    'dlkt_info_private.publish_news_corpus(bigint, bigint, timestamp with time zone)',
    'dlkt_info_private.history_canonical(jsonb)',
    'dlkt_info_private.history_digest(jsonb)',
    'dlkt_info_private.history_exact(jsonb, text[])',
    'dlkt_info_private.history_stamp(text)',
    'dlkt_info_private.history_purge()',
    'dlkt_info_private.history_capture(jsonb)',
    'dlkt_info_private.history_page(date, text, text, integer, timestamp with time zone, text)',
    'dlkt_info_private.history_pending_epochs(integer)',
    'dlkt_info_private.history_require_worker()'
  ]::text[];
  -- Manifest v3 uses effective privileges (including inherited/PUBLIC grants).
  -- MAINTAIN was introduced in PostgreSQL 17; never ask older servers about it.
  v_table_privileges text[] := array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']::text[]
    || case when current_setting('server_version_num')::integer >= 170000 then array['MAINTAIN']::text[] else array[]::text[] end;
  v_column_privileges text[] := array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']::text[];
  v_sequence_privileges text[] := array['USAGE', 'SELECT', 'UPDATE']::text[];
  v_public_relations text[] := array[
    'public.dlkt_info_briefing_cards',
    'public.dlkt_info_briefing_events',
    'public.dlkt_info_briefing_runs',
    'public.dlkt_info_briefing_targets',
    'public.dlkt_info_briefings',
    'public.dlkt_info_delivery_endpoints',
    'public.dlkt_info_delivery_receipts',
    'public.dlkt_info_interest_rules',
    'public.dlkt_info_profiles',
    'public.dlkt_info_user_memory'
  ]::text[];
  v_public_authenticated_tables jsonb := '{"public.dlkt_info_briefing_cards":["SELECT"],"public.dlkt_info_briefing_events":["SELECT"],"public.dlkt_info_briefing_runs":["SELECT"],"public.dlkt_info_briefing_targets":["SELECT","INSERT","UPDATE","DELETE"],"public.dlkt_info_briefings":["SELECT","INSERT","UPDATE","DELETE"],"public.dlkt_info_delivery_endpoints":["SELECT","INSERT","UPDATE","DELETE"],"public.dlkt_info_delivery_receipts":["SELECT"],"public.dlkt_info_interest_rules":["SELECT","INSERT","UPDATE","DELETE"],"public.dlkt_info_profiles":["SELECT","INSERT","UPDATE"],"public.dlkt_info_user_memory":["SELECT","INSERT","UPDATE","DELETE"]}'::jsonb;
  v_event_sequence oid;
  v_public_data_permissions_ok boolean := false;
  v_instance_id uuid;
  v_relations_present integer := 0;
  v_relations_total integer := 0;
  v_functions_present integer := 0;
  v_functions_total integer := 0;
  v_rls_present integer := 0;
  v_rls_total integer := 0;
  v_policies_present integer := 0;
  v_policies_total integer := 0;
  v_triggers_present integer := 0;
  v_triggers_total integer := 0;
  v_identity_ok boolean := false;
  v_relations_ok boolean := false;
  v_functions_ok boolean := false;
  v_rls_ok boolean := false;
  v_policies_ok boolean := false;
  v_triggers_ok boolean := false;
  v_private_schema_ok boolean := false;
  v_private_tables_ok boolean := false;
  v_public_rpc_permissions_ok boolean := false;
  v_private_function_permissions_ok boolean := false;
  v_security_definer_ok boolean := false;
  v_search_path_ok boolean := false;
  v_no_unexpected_objects boolean := false;
  v_ready boolean := false;
  v_activation_receipt text;
begin
  select instance_id into v_instance_id
  from dlkt_info_private.system_identity
  where singleton
  limit 1;

  select
    count(*) = 1
      and bool_and(product_id = 'dlkt-info')
      and bool_and(engine_id = 'dlkt-info-inphocore-engine-orchestra')
      and bool_and(data_foundation_version = 'dlkt-info-data-1')
      and bool_and(persistence_version = 'dlkt-info-persistence-2')
      and bool_and(schema_revision = '20261113115256_dlkt_info_provisioning_identity_guard')
      and bool_and(data_region = 'eu-central-1')
      and bool_and(dedicated)
      and bool_and(not automatic_execution)
      and bool_and(not public_cards_enabled)
  into v_identity_ok
  from dlkt_info_private.system_identity;

  select count(*) into v_relations_present
  from unnest(v_required_relations) as required(relation_name)
  where to_regclass(required.relation_name) is not null;

  select count(*) into v_relations_total
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r'
    and (n.nspname = 'dlkt_info_private' or (n.nspname = 'public' and c.relname like 'dlkt_info_%'));

  v_relations_ok := v_relations_present = cardinality(v_required_relations);

  select count(*) into v_functions_present
  from unnest(v_required_functions) as required(function_signature)
  where to_regprocedure(required.function_signature) is not null;

  select count(*) into v_functions_total
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'public' and p.proname like 'dlkt_info_%')
     or n.nspname = 'dlkt_info_private';

  v_functions_ok := v_functions_present = cardinality(v_required_functions);

  select count(*) into v_rls_present
  from unnest(v_required_rls) as required(relation_name)
  join pg_class c on c.oid = to_regclass(required.relation_name)
  where c.relrowsecurity;

  select count(*) into v_rls_total
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and c.relrowsecurity
    and (n.nspname = 'dlkt_info_private' or (n.nspname = 'public' and c.relname like 'dlkt_info_%'));

  v_rls_ok := v_rls_present = cardinality(v_required_rls);

  select count(*) into v_policies_present
  from unnest(v_required_policies) as required(policy_signature)
  where exists (
    select 1 from pg_policies p
    where format('%s.%s.%s:%s:%s', p.schemaname, p.tablename, p.policyname, p.cmd, array_to_string(p.roles, ',')) = required.policy_signature
  );

  select count(*) into v_policies_total
  from pg_policies p
  where p.schemaname in ('public', 'dlkt_info_private')
    and (p.schemaname = 'dlkt_info_private' or p.tablename like 'dlkt_info_%');

  v_policies_ok := v_policies_present = cardinality(v_required_policies);

  -- pg_trigger preserves the original non-internal trigger scope and also sees
  -- statement TRUNCATE triggers, which information_schema.triggers omits.
  select count(*) into v_triggers_present
  from unnest(v_required_triggers) as required(trigger_signature)
  where exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where not t.tgisinternal and t.tgenabled in ('O','A')
      and format('%s.%s.%s', n.nspname, c.relname, t.tgname) = required.trigger_signature
  );

  select count(*) into v_triggers_total
  from pg_trigger t
  join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
  where not t.tgisinternal and (
    (n.nspname in ('public','dlkt_info_private') and (n.nspname='dlkt_info_private' or c.relname like 'dlkt_info_%'))
    or (n.nspname='auth' and c.relname='users' and t.tgname='on_auth_user_created_dlkt_info')
  );

  v_triggers_ok := v_triggers_present = cardinality(v_required_triggers);

  v_private_schema_ok :=
    not has_schema_privilege('anon', 'dlkt_info_private', 'USAGE')
    and has_schema_privilege('authenticated', 'dlkt_info_private', 'USAGE')
    and has_schema_privilege('service_role', 'dlkt_info_private', 'USAGE');

  -- The private table boundary has the same deny-all semantics for untrusted
  -- roles as before, now including every table/column privilege and grant option.
  select coalesce(bool_and(coalesce(
    not has_table_privilege('anon', to_regclass(required.relation_name), privilege.name)
    and not has_table_privilege('anon', to_regclass(required.relation_name), privilege.name || ' WITH GRANT OPTION')
    and not has_table_privilege('authenticated', to_regclass(required.relation_name), privilege.name)
    and not has_table_privilege('authenticated', to_regclass(required.relation_name), privilege.name || ' WITH GRANT OPTION')
  , false)), false) into v_private_tables_ok
  from unnest(v_private_relations) as required(relation_name)
  cross join unnest(v_table_privileges) as privilege(name);

  v_private_tables_ok := v_private_tables_ok and coalesce((
    select bool_and(coalesce(
      not has_any_column_privilege('anon', to_regclass(required.relation_name), privilege.name)
      and not has_any_column_privilege('anon', to_regclass(required.relation_name), privilege.name || ' WITH GRANT OPTION')
      and not has_any_column_privilege('authenticated', to_regclass(required.relation_name), privilege.name)
      and not has_any_column_privilege('authenticated', to_regclass(required.relation_name), privilege.name || ' WITH GRANT OPTION')
    , false))
    from unnest(v_private_relations) as required(relation_name)
    cross join unnest(v_column_privileges) as privilege(name)
  ), false);

  -- The authenticated table operations are an exact set, never merely required
  -- minimums. anon has none; PUBLIC grants are included by privilege inquiry.
  -- All table privileges remain required for the trusted service_role, but its
  -- additional administrative/grant-option privileges are intentionally retained.
  select coalesce(bool_and(coalesce(
    not has_table_privilege('anon', to_regclass(required.relation_name), privilege.name)
    and not has_table_privilege('anon', to_regclass(required.relation_name), privilege.name || ' WITH GRANT OPTION')
    and has_table_privilege('authenticated', to_regclass(required.relation_name), privilege.name)
      = ((v_public_authenticated_tables -> required.relation_name) ? privilege.name)
    and not has_table_privilege('authenticated', to_regclass(required.relation_name), privilege.name || ' WITH GRANT OPTION')
    and has_table_privilege('service_role', to_regclass(required.relation_name), privilege.name)
  , false)), false) into v_public_data_permissions_ok
  from unnest(v_public_relations) as required(relation_name)
  cross join unnest(v_table_privileges) as privilege(name);

  v_public_data_permissions_ok := v_public_data_permissions_ok and coalesce((
    select bool_and(coalesce(
      not has_any_column_privilege('anon', to_regclass(required.relation_name), privilege.name)
      and not has_any_column_privilege('anon', to_regclass(required.relation_name), privilege.name || ' WITH GRANT OPTION')
      and has_any_column_privilege('authenticated', to_regclass(required.relation_name), privilege.name)
        = ((v_public_authenticated_tables -> required.relation_name) ? privilege.name)
      and not has_any_column_privilege('authenticated', to_regclass(required.relation_name), privilege.name || ' WITH GRANT OPTION')
    , false))
    from unnest(v_public_relations) as required(relation_name)
    cross join unnest(v_column_privileges) as privilege(name)
  ), false);

  -- Reject even redundant explicit column grants available to the untrusted
  -- roles, directly or through inherited roles. Table-level grants above are
  -- the sole intended source of their column privileges.
  v_public_data_permissions_ok := v_public_data_permissions_ok and not exists (
    select 1
    from pg_attribute a
    cross join lateral aclexplode(case when cardinality(a.attacl) > 0 then a.attacl end) as acl
    where a.attrelid = any(array(select to_regclass(r) from unnest(v_public_relations) as r))
      and a.attnum > 0 and not a.attisdropped
      and case when acl.grantee = 0 then true else
        pg_has_role('anon', acl.grantee, 'USAGE') or pg_has_role('authenticated', acl.grantee, 'USAGE')
      end
  );
  v_private_tables_ok := v_private_tables_ok and not exists (
    select 1
    from pg_attribute a
    cross join lateral aclexplode(case when cardinality(a.attacl) > 0 then a.attacl end) as acl
    where a.attrelid = any(array(select to_regclass(r) from unnest(v_private_relations) as r))
      and a.attnum > 0 and not a.attisdropped
      and case when acl.grantee = 0 then true else
        pg_has_role('anon', acl.grantee, 'USAGE') or pg_has_role('authenticated', acl.grantee, 'USAGE')
      end
  );

  select c.oid into v_event_sequence
  from pg_class c
  where c.oid = to_regclass('public.dlkt_info_briefing_events_id_seq') and c.relkind = 'S';

  v_public_data_permissions_ok := v_public_data_permissions_ok
    and v_event_sequence is not null
    and coalesce((
      select bool_and(coalesce(
        not has_sequence_privilege('anon', v_event_sequence, privilege.name)
        and not has_sequence_privilege('anon', v_event_sequence, privilege.name || ' WITH GRANT OPTION')
        and not has_sequence_privilege('authenticated', v_event_sequence, privilege.name)
        and not has_sequence_privilege('authenticated', v_event_sequence, privilege.name || ' WITH GRANT OPTION')
      , false))
      from unnest(v_sequence_privileges) as privilege(name)
    ), false)
    and coalesce(has_sequence_privilege('service_role', v_event_sequence, 'USAGE'), false)
    and coalesce(has_sequence_privilege('service_role', v_event_sequence, 'SELECT'), false);

  select coalesce(bool_and(
    has_function_privilege('service_role', to_regprocedure(required.function_signature), 'EXECUTE') = (required.function_signature = any(v_public_service_functions))
    and has_function_privilege('anon', to_regprocedure(required.function_signature), 'EXECUTE') = (required.function_signature = any(v_public_anon_functions))
    and has_function_privilege('authenticated', to_regprocedure(required.function_signature), 'EXECUTE') = (required.function_signature = any(v_public_authenticated_functions))
  ), false) into v_public_rpc_permissions_ok
  from unnest(v_public_functions) as required(function_signature)
  where to_regprocedure(required.function_signature) is not null;

  select coalesce(bool_and(
    has_function_privilege('anon', to_regprocedure(required.function_signature), 'EXECUTE') = (required.function_signature = any(v_private_anon_functions))
    and has_function_privilege('authenticated', to_regprocedure(required.function_signature), 'EXECUTE') = (required.function_signature = any(v_private_authenticated_functions))
    and has_function_privilege('service_role', to_regprocedure(required.function_signature), 'EXECUTE') = (required.function_signature = any(v_private_service_functions))
  ), false) into v_private_function_permissions_ok
  from unnest(v_private_functions) as required(function_signature)
  where to_regprocedure(required.function_signature) is not null;

  select coalesce(bool_and(
    p.prosecdef = (required.function_signature = any(v_public_definer_functions))
    and (p.prosecdef or required.function_signature = any(v_public_invoker_functions))
  ), false) into v_security_definer_ok
  from unnest(v_public_functions) as required(function_signature)
  join pg_proc p on p.oid = to_regprocedure(required.function_signature);

  v_security_definer_ok := v_security_definer_ok and coalesce((
    select bool_and(
      p.prosecdef = (required.function_signature = any(v_private_definer_functions))
      and (p.prosecdef or required.function_signature = any(v_private_invoker_functions))
    )
    from unnest(v_private_functions) as required(function_signature)
    join pg_proc p on p.oid = to_regprocedure(required.function_signature)
  ), false);

  select coalesce(bool_and(exists (
    select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as config(value) where config.value like 'search_path=%'
  )), false) into v_search_path_ok
  from unnest(v_required_functions) as required(function_signature)
  join pg_proc p on p.oid = to_regprocedure(required.function_signature);

  -- Archive-only additions. The ten existing public table ACLs and all existing
  -- private-data checks above remain unchanged; this is a separate exact public
  -- copy table and a secret hash table with stricter service-role restrictions.
  v_public_data_permissions_ok := v_public_data_permissions_ok and coalesce((
    select bool_and(
      has_table_privilege(role.name,'public.dlkt_info_shared_cards',privilege.name) = (privilege.name='SELECT')
      and not has_table_privilege(role.name,'public.dlkt_info_shared_cards',privilege.name || ' WITH GRANT OPTION')
    ) from unnest(array['anon','authenticated','service_role']) as role(name)
    cross join unnest(v_table_privileges) as privilege(name)
  ),false) and coalesce((
    select bool_and(
      has_any_column_privilege(role.name,'public.dlkt_info_shared_cards',privilege.name) = (privilege.name='SELECT')
      and not has_any_column_privilege(role.name,'public.dlkt_info_shared_cards',privilege.name || ' WITH GRANT OPTION')
    ) from unnest(array['anon','authenticated','service_role']) as role(name)
    cross join unnest(v_column_privileges) as privilege(name)
  ),false);
  v_private_tables_ok := v_private_tables_ok and coalesce((
    select bool_and(
      not has_table_privilege(role.name,'dlkt_info_private.share_archive_writer',privilege.name)
      and not has_table_privilege(role.name,'dlkt_info_private.share_archive_writer',privilege.name || ' WITH GRANT OPTION')
    ) from unnest(array['anon','authenticated','service_role']) as role(name)
    cross join unnest(v_table_privileges) as privilege(name)
  ),false) and coalesce((
    select bool_and(
      not has_any_column_privilege(role.name,'dlkt_info_private.share_archive_writer',privilege.name)
      and not has_any_column_privilege(role.name,'dlkt_info_private.share_archive_writer',privilege.name || ' WITH GRANT OPTION')
    ) from unnest(array['anon','authenticated','service_role']) as role(name)
    cross join unnest(v_column_privileges) as privilege(name)
  ),false);
  v_public_data_permissions_ok := v_public_data_permissions_ok and not exists (
    select 1 from pg_attribute a
    cross join lateral aclexplode(case when cardinality(a.attacl)>0 then a.attacl end) acl
    where a.attrelid='public.dlkt_info_shared_cards'::regclass and a.attnum>0 and not a.attisdropped
      and case when acl.grantee=0 then true else
        pg_has_role('anon',acl.grantee,'USAGE') or pg_has_role('authenticated',acl.grantee,'USAGE') or pg_has_role('service_role',acl.grantee,'USAGE') end
  ) and not exists (
    select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl
    where c.oid='public.dlkt_info_shared_cards'::regclass and acl.grantee=0
  );
  v_private_tables_ok := v_private_tables_ok and not exists (
    select 1 from pg_attribute a
    cross join lateral aclexplode(case when cardinality(a.attacl)>0 then a.attacl end) acl
    where a.attrelid='dlkt_info_private.share_archive_writer'::regclass and a.attnum>0 and not a.attisdropped
      and case when acl.grantee=0 then true else
        pg_has_role('anon',acl.grantee,'USAGE') or pg_has_role('authenticated',acl.grantee,'USAGE') or pg_has_role('service_role',acl.grantee,'USAGE') end
  );
  v_policies_ok := v_policies_ok and exists (
    select 1 from pg_policy p where p.polrelid='public.dlkt_info_shared_cards'::regclass
      and p.polname='dlkt_info_shared_cards_public_read' and p.polcmd='r' and p.polpermissive
      and pg_get_expr(p.polqual,p.polrelid)='true' and p.polwithcheck is null
  );
  v_triggers_ok := v_triggers_ok and exists (
    select 1 from pg_trigger t where t.tgrelid='public.dlkt_info_shared_cards'::regclass
      and t.tgname='dlkt_info_shared_cards_immutable' and t.tgtype=27 and t.tgenabled in ('O','A')
      and t.tgfoid='dlkt_info_private.prevent_share_archive_mutation()'::regprocedure
  ) and exists (
    select 1 from pg_trigger t where t.tgrelid='public.dlkt_info_shared_cards'::regclass
      and t.tgname='dlkt_info_shared_cards_no_truncate' and t.tgtype=34 and t.tgenabled in ('O','A')
      and t.tgfoid='dlkt_info_private.prevent_share_archive_mutation()'::regprocedure
  );
  v_search_path_ok := v_search_path_ok and coalesce((
    select bool_and(p.proconfig @> array['search_path=""']::text[])
    from pg_proc p where p.oid = any(array[
      'dlkt_info_private.share_archive_content(jsonb)'::regprocedure,
      'dlkt_info_private.valid_share_archive_card(jsonb)'::regprocedure,
      'dlkt_info_private.prevent_share_archive_mutation()'::regprocedure,
      'public.dlkt_info_capture_shared_card(jsonb,timestamptz,timestamptz,boolean)'::regprocedure
    ])
  ),false);

  -- Public candidate cache retains strict SELECT-only application roles.
  v_public_data_permissions_ok := v_public_data_permissions_ok and coalesce((
    select bool_and(has_table_privilege(role.name,'public.dlkt_info_news_candidates',privilege.name)=(privilege.name='SELECT')
      and not has_table_privilege(role.name,'public.dlkt_info_news_candidates',privilege.name || ' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) as role(name)
    cross join unnest(v_table_privileges) as privilege(name)
  ),false) and coalesce((
    select bool_and(has_any_column_privilege(role.name,'public.dlkt_info_news_candidates',privilege.name)=(privilege.name='SELECT')
      and not has_any_column_privilege(role.name,'public.dlkt_info_news_candidates',privilege.name || ' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) as role(name)
    cross join unnest(v_column_privileges) as privilege(name)
  ),false) and not exists (
    select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl
    where c.oid='public.dlkt_info_news_candidates'::regclass and acl.grantee=0
  ) and not exists (
    select 1 from pg_attribute a cross join lateral aclexplode(case when cardinality(a.attacl)>0 then a.attacl end) acl
    where a.attrelid='public.dlkt_info_news_candidates'::regclass and a.attnum>0 and not a.attisdropped
      and case when acl.grantee=0 then true else pg_has_role('anon',acl.grantee,'USAGE') or pg_has_role('authenticated',acl.grantee,'USAGE') or pg_has_role('service_role',acl.grantee,'USAGE') end
  );
  v_policies_ok := v_policies_ok and exists (
    select 1 from pg_policy p where p.polrelid='public.dlkt_info_news_candidates'::regclass
      and p.polname='dlkt_info_news_candidates_public_read' and p.polcmd='r' and p.polpermissive
      and pg_get_expr(p.polqual,p.polrelid)='true' and p.polwithcheck is null
  );
  v_search_path_ok := v_search_path_ok and coalesce((
    select bool_and(p.proconfig @> array['search_path=""']::text[]) from pg_proc p
    where p.oid=any(array['dlkt_info_private.valid_news_candidate_publisher(text,text)'::regprocedure,
      'dlkt_info_private.valid_news_candidate(jsonb,timestamptz)'::regprocedure,'public.dlkt_info_upsert_news_candidates(jsonb)'::regprocedure])
  ),false);

  -- Unclassified candidates remain nullable text, with the existing non-null category constraint intact.
  v_public_data_permissions_ok := v_public_data_permissions_ok and exists (
    select 1 from pg_attribute a where a.attrelid='public.dlkt_info_news_candidates'::regclass
      and a.attname='category' and not a.attisdropped and not a.attnotnull and a.atttypid='text'::regtype
  ) and exists (
    select 1 from pg_constraint c where c.conrelid='public.dlkt_info_news_candidates'::regclass
      and c.conname='dlkt_info_news_candidates_category_check' and c.contype='c' and c.convalidated
      and pg_get_expr(c.conbin,c.conrelid)='(category = ANY (ARRAY[''world''::text, ''business''::text, ''technology''::text, ''money''::text, ''health''::text, ''sport''::text, ''gaming''::text, ''culture''::text, ''shopping''::text, ''travel''::text, ''work''::text, ''education''::text, ''family''::text, ''science''::text, ''environment''::text, ''public-affairs''::text, ''digital-life''::text, ''food''::text, ''housing''::text, ''weather''::text]))'
  );
  -- Continuous refresh state and receipts are private even from service-role REST access.
  v_private_tables_ok := v_private_tables_ok and coalesce((
    select bool_and(not has_table_privilege(role.name,relation.name,privilege.name)
      and not has_table_privilege(role.name,relation.name,privilege.name || ' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) role(name)
    cross join unnest(array['dlkt_info_private.public_refresh_state','dlkt_info_private.public_refresh_runs']) relation(name)
    cross join unnest(v_table_privileges) privilege(name)
  ),false) and coalesce((
    select bool_and(not has_any_column_privilege(role.name,relation.name,privilege.name)
      and not has_any_column_privilege(role.name,relation.name,privilege.name || ' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) role(name)
    cross join unnest(array['dlkt_info_private.public_refresh_state','dlkt_info_private.public_refresh_runs']) relation(name)
    cross join unnest(v_column_privileges) privilege(name)
  ),false) and not exists (
    select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl
    where c.oid=any(array['dlkt_info_private.public_refresh_state'::regclass,'dlkt_info_private.public_refresh_runs'::regclass]) and acl.grantee=0
  ) and not exists (
    select 1 from pg_attribute a cross join lateral aclexplode(case when cardinality(a.attacl)>0 then a.attacl end) acl
    where a.attrelid=any(array['dlkt_info_private.public_refresh_state'::regclass,'dlkt_info_private.public_refresh_runs'::regclass]) and a.attnum>0 and not a.attisdropped
      and case when acl.grantee=0 then true else pg_has_role('anon',acl.grantee,'USAGE') or pg_has_role('authenticated',acl.grantee,'USAGE') or pg_has_role('service_role',acl.grantee,'USAGE') end
  );
  v_search_path_ok := v_search_path_ok and coalesce((select bool_and(p.proconfig @> array['search_path=""']::text[])
    from pg_proc p where p.oid=any(array['dlkt_info_private.require_public_refresh_writer()'::regprocedure,'dlkt_info_private.valid_public_refresh_snapshot(jsonb, timestamp with time zone)'::regprocedure,'public.dlkt_info_read_public_snapshot()'::regprocedure,'public.dlkt_info_claim_public_refresh(uuid, jsonb)'::regprocedure,'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)'::regprocedure,'public.dlkt_info_fail_public_refresh(uuid, bigint, text)'::regprocedure])),false);
  v_public_rpc_permissions_ok := v_public_rpc_permissions_ok and not exists (
    select 1 from pg_proc p cross join lateral aclexplode(p.proacl) acl
    where p.oid=any(array['dlkt_info_private.require_public_refresh_writer()'::regprocedure,'dlkt_info_private.valid_public_refresh_snapshot(jsonb, timestamp with time zone)'::regprocedure,'public.dlkt_info_read_public_snapshot()'::regprocedure,'public.dlkt_info_claim_public_refresh(uuid, jsonb)'::regprocedure,'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)'::regprocedure,'public.dlkt_info_fail_public_refresh(uuid, bigint, text)'::regprocedure]) and acl.grantee=0
  ) and coalesce((select bool_and(not has_function_privilege(role.name,p.oid,'EXECUTE WITH GRANT OPTION'))
    from pg_proc p cross join unnest(array['anon','authenticated','service_role']) role(name)
    where p.oid=any(array['dlkt_info_private.require_public_refresh_writer()'::regprocedure,'dlkt_info_private.valid_public_refresh_snapshot(jsonb, timestamp with time zone)'::regprocedure,'public.dlkt_info_read_public_snapshot()'::regprocedure,'public.dlkt_info_claim_public_refresh(uuid, jsonb)'::regprocedure,'public.dlkt_info_publish_public_snapshot(uuid, bigint, jsonb, text)'::regprocedure,'public.dlkt_info_fail_public_refresh(uuid, bigint, text)'::regprocedure])),false);

  -- This forward change admits only the two reviewed national Romanian publisher origins.
  v_public_data_permissions_ok := v_public_data_permissions_ok
    and dlkt_info_private.valid_news_candidate_publisher('Digi24','https://www.digi24.ro/stiri/checked-origin')
    and dlkt_info_private.valid_news_candidate_publisher('HotNews.ro','https://hotnews.ro/checked-origin')
    and not dlkt_info_private.valid_news_candidate_publisher('HotNews.ro','https://www.digi24.ro/stiri/checked-origin')
    and not dlkt_info_private.valid_news_candidate_publisher('Digi24','https://www.digi24.ro.attacker.invalid/stiri/checked-origin');

  -- This additional national edition admits one exact reviewed Italian article origin.
  -- Publisher provenance does not establish city-level reporting.
  v_public_data_permissions_ok := v_public_data_permissions_ok
    and dlkt_info_private.valid_news_candidate_publisher('la Repubblica','https://www.repubblica.it/politica/checked-origin')
    and not dlkt_info_private.valid_news_candidate_publisher('la Repubblica','https://repubblica.it/politica/checked-origin')
    and not dlkt_info_private.valid_news_candidate_publisher('la Repubblica','https://www.repubblica.it.attacker.invalid/politica/checked-origin')
    and not dlkt_info_private.valid_news_candidate_publisher('Digi24','https://www.repubblica.it/politica/checked-origin');

  -- Corpus and diagnostics stay private; only purpose-bound server RPCs can access them.
  v_private_tables_ok := v_private_tables_ok and coalesce((
    select bool_and(not has_table_privilege(role.name,relation.name,privilege.name)
      and not has_table_privilege(role.name,relation.name,privilege.name || ' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) role(name)
    cross join unnest(array['dlkt_info_private.news_corpus_epochs']) relation(name)
    cross join unnest(v_table_privileges) privilege(name)
  ),false) and coalesce((
    select bool_and(not has_any_column_privilege(role.name,relation.name,privilege.name)
      and not has_any_column_privilege(role.name,relation.name,privilege.name || ' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) role(name)
    cross join unnest(array['dlkt_info_private.news_corpus_epochs']) relation(name)
    cross join unnest(v_column_privileges) privilege(name)
  ),false) and not exists (
    select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl
    where c.oid='dlkt_info_private.news_corpus_epochs'::regclass and acl.grantee=0
  ) and not exists (
    select 1 from pg_attribute a cross join lateral aclexplode(case when cardinality(a.attacl)>0 then a.attacl end) acl
    where a.attrelid='dlkt_info_private.news_corpus_epochs'::regclass and a.attnum>0 and not a.attisdropped
      and case when acl.grantee=0 then true else pg_has_role('anon',acl.grantee,'USAGE') or pg_has_role('authenticated',acl.grantee,'USAGE') or pg_has_role('service_role',acl.grantee,'USAGE') end
  );
  v_search_path_ok := v_search_path_ok and coalesce((select bool_and(p.proconfig @> array['search_path=""']::text[])
    from pg_proc p where p.oid=any(array['dlkt_info_private.valid_news_diagnostics(jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.news_fold(text)'::regprocedure,'dlkt_info_private.news_local_anchors(text, text)'::regprocedure,'dlkt_info_private.valid_news_local_article(jsonb, jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.valid_news_corpus(jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.publish_news_corpus(bigint, bigint, timestamp with time zone)'::regprocedure,'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)'::regprocedure,'public.dlkt_info_read_news_corpus(bigint)'::regprocedure,'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)'::regprocedure])),false);
  v_public_rpc_permissions_ok := v_public_rpc_permissions_ok and not exists (
    select 1 from pg_proc p cross join lateral aclexplode(p.proacl) acl
    where p.oid=any(array['dlkt_info_private.valid_news_diagnostics(jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.news_fold(text)'::regprocedure,'dlkt_info_private.news_local_anchors(text, text)'::regprocedure,'dlkt_info_private.valid_news_local_article(jsonb, jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.valid_news_corpus(jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.publish_news_corpus(bigint, bigint, timestamp with time zone)'::regprocedure,'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)'::regprocedure,'public.dlkt_info_read_news_corpus(bigint)'::regprocedure,'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)'::regprocedure]) and acl.grantee=0
  ) and coalesce((select bool_and(not has_function_privilege(role.name,p.oid,'EXECUTE WITH GRANT OPTION'))
    from pg_proc p cross join unnest(array['anon','authenticated','service_role']) role(name)
    where p.oid=any(array['dlkt_info_private.valid_news_diagnostics(jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.news_fold(text)'::regprocedure,'dlkt_info_private.news_local_anchors(text, text)'::regprocedure,'dlkt_info_private.valid_news_local_article(jsonb, jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.valid_news_corpus(jsonb, timestamp with time zone)'::regprocedure,'dlkt_info_private.publish_news_corpus(bigint, bigint, timestamp with time zone)'::regprocedure,'public.dlkt_info_stage_news_corpus(uuid, bigint, jsonb, text, jsonb)'::regprocedure,'public.dlkt_info_read_news_corpus(bigint)'::regprocedure,'public.dlkt_info_find_news_corpus_article(text, text, text, bigint)'::regprocedure])),false);
  v_private_tables_ok := v_private_tables_ok and 2 = (
    select count(*) from pg_attribute a where a.attrelid=any(array['dlkt_info_private.public_refresh_state'::regclass,'dlkt_info_private.public_refresh_runs'::regclass])
      and a.attname='news_diagnostics' and not a.attisdropped and a.atttypid='jsonb'::regtype
  ) and 2 = (
    select count(*) from pg_constraint c where (c.conrelid='dlkt_info_private.public_refresh_state'::regclass and c.conname='public_refresh_news_diagnostics_size'
      or c.conrelid='dlkt_info_private.public_refresh_runs'::regclass and c.conname='public_refresh_run_news_diagnostics_size') and c.contype='c' and c.convalidated
  );

  -- Archive tables are denied even to service_role; only exact machine wrappers are callable.
  v_private_tables_ok := v_private_tables_ok and coalesce((
    select bool_and(not has_table_privilege(r.name,t.name,p.name) and not has_table_privilege(r.name,t.name,p.name||' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) r(name)
    cross join unnest(array['dlkt_info_private.news_history_rights','dlkt_info_private.news_history_receipts','dlkt_info_private.news_history_latest','dlkt_info_private.news_history_worker_key']) t(name) cross join unnest(v_table_privileges) p(name)
  ),false) and coalesce((
    select bool_and(not has_any_column_privilege(r.name,t.name,p.name) and not has_any_column_privilege(r.name,t.name,p.name||' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) r(name)
    cross join unnest(array['dlkt_info_private.news_history_rights','dlkt_info_private.news_history_receipts','dlkt_info_private.news_history_latest','dlkt_info_private.news_history_worker_key']) t(name) cross join unnest(v_column_privileges) p(name)
  ),false) and not exists(
    select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl
    where c.oid=any(array['dlkt_info_private.news_history_rights'::regclass,'dlkt_info_private.news_history_receipts'::regclass,'dlkt_info_private.news_history_latest'::regclass,'dlkt_info_private.news_history_worker_key'::regclass]) and acl.grantee=0
  ) and not exists(
    select 1 from pg_attribute a cross join lateral aclexplode(case when cardinality(a.attacl)>0 then a.attacl end) acl
    where a.attrelid=any(array['dlkt_info_private.news_history_rights'::regclass,'dlkt_info_private.news_history_receipts'::regclass,'dlkt_info_private.news_history_latest'::regclass,'dlkt_info_private.news_history_worker_key'::regclass]) and a.attnum>0 and not a.attisdropped
      and case when acl.grantee=0 then true else pg_has_role('anon',acl.grantee,'USAGE') or pg_has_role('authenticated',acl.grantee,'USAGE') or pg_has_role('service_role',acl.grantee,'USAGE') end
  );
  v_search_path_ok := v_search_path_ok and coalesce((
    select bool_and(p.proconfig @> array['search_path=""']::text[]) from pg_proc p where p.oid=any(array['dlkt_info_private.history_canonical(jsonb)'::regprocedure,'dlkt_info_private.history_digest(jsonb)'::regprocedure,'dlkt_info_private.history_exact(jsonb, text[])'::regprocedure,'dlkt_info_private.history_stamp(text)'::regprocedure,'dlkt_info_private.history_purge()'::regprocedure,'dlkt_info_private.history_capture(jsonb)'::regprocedure,'dlkt_info_private.history_page(date, text, text, integer, timestamp with time zone, text)'::regprocedure,'dlkt_info_private.history_pending_epochs(integer)'::regprocedure,'dlkt_info_private.history_require_worker()'::regprocedure,'dlkt_info_private.history_worker_pending(integer)'::regprocedure,'dlkt_info_private.history_worker_epoch(bigint)'::regprocedure,'dlkt_info_private.history_worker_capture(jsonb)'::regprocedure,'dlkt_info_private.history_worker_purge()'::regprocedure,'public.dlkt_info_history_pending(integer)'::regprocedure,'public.dlkt_info_history_epoch(bigint)'::regprocedure,'public.dlkt_info_history_capture(jsonb)'::regprocedure,'public.dlkt_info_history_purge()'::regprocedure])
  ),false);
  v_private_function_permissions_ok := v_private_function_permissions_ok and not exists(
    select 1 from pg_proc p cross join lateral aclexplode(p.proacl) acl
    where p.oid=any(array['dlkt_info_private.history_canonical(jsonb)'::regprocedure,'dlkt_info_private.history_digest(jsonb)'::regprocedure,'dlkt_info_private.history_exact(jsonb, text[])'::regprocedure,'dlkt_info_private.history_stamp(text)'::regprocedure,'dlkt_info_private.history_purge()'::regprocedure,'dlkt_info_private.history_capture(jsonb)'::regprocedure,'dlkt_info_private.history_page(date, text, text, integer, timestamp with time zone, text)'::regprocedure,'dlkt_info_private.history_pending_epochs(integer)'::regprocedure,'dlkt_info_private.history_require_worker()'::regprocedure,'dlkt_info_private.history_worker_pending(integer)'::regprocedure,'dlkt_info_private.history_worker_epoch(bigint)'::regprocedure,'dlkt_info_private.history_worker_capture(jsonb)'::regprocedure,'dlkt_info_private.history_worker_purge()'::regprocedure,'public.dlkt_info_history_pending(integer)'::regprocedure,'public.dlkt_info_history_epoch(bigint)'::regprocedure,'public.dlkt_info_history_capture(jsonb)'::regprocedure,'public.dlkt_info_history_purge()'::regprocedure]) and acl.grantee=0
  ) and coalesce((
    select bool_and(not has_function_privilege(r.name,p.oid,'EXECUTE WITH GRANT OPTION'))
    from pg_proc p cross join unnest(array['anon','authenticated','service_role']) r(name)
    where p.oid=any(array['dlkt_info_private.history_canonical(jsonb)'::regprocedure,'dlkt_info_private.history_digest(jsonb)'::regprocedure,'dlkt_info_private.history_exact(jsonb, text[])'::regprocedure,'dlkt_info_private.history_stamp(text)'::regprocedure,'dlkt_info_private.history_purge()'::regprocedure,'dlkt_info_private.history_capture(jsonb)'::regprocedure,'dlkt_info_private.history_page(date, text, text, integer, timestamp with time zone, text)'::regprocedure,'dlkt_info_private.history_pending_epochs(integer)'::regprocedure,'dlkt_info_private.history_require_worker()'::regprocedure,'dlkt_info_private.history_worker_pending(integer)'::regprocedure,'dlkt_info_private.history_worker_epoch(bigint)'::regprocedure,'dlkt_info_private.history_worker_capture(jsonb)'::regprocedure,'dlkt_info_private.history_worker_purge()'::regprocedure,'public.dlkt_info_history_pending(integer)'::regprocedure,'public.dlkt_info_history_epoch(bigint)'::regprocedure,'public.dlkt_info_history_capture(jsonb)'::regprocedure,'public.dlkt_info_history_purge()'::regprocedure])
  ),false);
  v_security_definer_ok := v_security_definer_ok and coalesce((
    select bool_and(not p.prosecdef and p.prosqlbody is not null) from pg_proc p where p.oid=any(array['public.dlkt_info_history_pending(integer)'::regprocedure,'public.dlkt_info_history_epoch(bigint)'::regprocedure,'public.dlkt_info_history_capture(jsonb)'::regprocedure,'public.dlkt_info_history_purge()'::regprocedure])
  ),false);


  -- Exact pilot boundary, additional to all earlier checks.
  v_private_function_permissions_ok := v_private_function_permissions_ok and coalesce((
    select p.prosecdef and p.proconfig=array['search_path=""']::text[] and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='6550f442775ce281182d743beb84492877f2c9a98c3071b90c1bebf6cafc7e92'
    from pg_proc p where p.oid=to_regprocedure('dlkt_info_private.reminder_push_track_changes()')
  ),false);
  v_triggers_ok := v_triggers_ok and exists(
    select 1 from pg_trigger where tgrelid='public.dlkt_info_user_memory'::regclass and tgname='dlkt_info_reminder_push_changes'
      and tgenabled='O' and tgfoid='dlkt_info_private.reminder_push_track_changes()'::regprocedure and tgtype=29
  );
  v_private_tables_ok := v_private_tables_ok and not exists(
    select 1 from unnest(array['dlkt_info_private.reminder_push_pilot','dlkt_info_private.reminder_push_devices','dlkt_info_private.reminder_push_receipts']) t(rel) cross join unnest(v_table_privileges) a(priv)
     where has_table_privilege('service_role',to_regclass(t.rel),a.priv)
        or has_table_privilege('service_role',to_regclass(t.rel),a.priv||' WITH GRANT OPTION')
  ) and not exists(
    select 1 from unnest(array['dlkt_info_private.reminder_push_pilot','dlkt_info_private.reminder_push_devices','dlkt_info_private.reminder_push_receipts']) t(rel) cross join unnest(v_column_privileges) a(priv)
     where has_any_column_privilege('service_role',to_regclass(t.rel),a.priv)
        or has_any_column_privilege('service_role',to_regclass(t.rel),a.priv||' WITH GRANT OPTION')
  );
  v_public_rpc_permissions_ok := v_public_rpc_permissions_ok and not exists(
    select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a
    where p.oid=to_regprocedure('public.dlkt_info_reminder_push(text, uuid, jsonb)') and a.grantee=0
  ) and not exists(
    select 1 from unnest(array['anon','authenticated','service_role']) r(role)
    where has_function_privilege(r.role,to_regprocedure('public.dlkt_info_reminder_push(text, uuid, jsonb)'),'EXECUTE WITH GRANT OPTION')
  );
  v_search_path_ok := v_search_path_ok and coalesce((select
    p.proconfig=array['search_path=""']::text[] and p.prosecdef
    and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='9c2458e2e660dae01fda13dde1c437d07f25514ec22c98ebf54805d71074cbef'
    from pg_proc p where p.oid=to_regprocedure('public.dlkt_info_reminder_push(text, uuid, jsonb)')),false);

  v_no_unexpected_objects :=
    v_relations_total = cardinality(v_required_relations)
    and v_functions_total = cardinality(v_required_functions)
    and v_rls_total = cardinality(v_required_rls)
    and v_policies_total = cardinality(v_required_policies)
    and v_triggers_total = cardinality(v_required_triggers);

  v_ready :=
    v_identity_ok
    and v_relations_ok
    and v_functions_ok
    and v_rls_ok
    and v_policies_ok
    and v_triggers_ok
    and v_private_schema_ok
    and v_private_tables_ok
    and v_public_data_permissions_ok
    and v_public_rpc_permissions_ok
    and v_private_function_permissions_ok
    and v_security_definer_ok
    and v_search_path_ok
    and v_no_unexpected_objects;

  if v_ready then
    v_activation_receipt := encode(sha256(convert_to(
      v_instance_id::text || ':' || 'af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223' || ':' || '20261207203000_dlkt_info_reminder_push',
      'UTF8'
    )), 'hex');
  end if;

  return jsonb_build_object(
    'version', 'dlkt-info-database-readiness-2',
    'instanceId', v_instance_id,
    'schemaRevision', '20261207203000_dlkt_info_reminder_push',
    'schemaFingerprint', 'af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223',
    'activationReceipt', v_activation_receipt,
    'ready', v_ready,
    'counts', jsonb_build_object(
      'relationsExpected', cardinality(v_required_relations),
      'relationsPresent', v_relations_present,
      'relationsTotal', v_relations_total,
      'functionsExpected', cardinality(v_required_functions),
      'functionsPresent', v_functions_present,
      'functionsTotal', v_functions_total,
      'rlsExpected', cardinality(v_required_rls),
      'rlsPresent', v_rls_present,
      'rlsTotal', v_rls_total,
      'policiesExpected', cardinality(v_required_policies),
      'policiesPresent', v_policies_present,
      'policiesTotal', v_policies_total,
      'triggersExpected', cardinality(v_required_triggers),
      'triggersPresent', v_triggers_present,
      'triggersTotal', v_triggers_total
    ),
    'checks', jsonb_build_object(
      'identity', v_identity_ok,
      'relations', v_relations_ok,
      'functions', v_functions_ok,
      'rls', v_rls_ok,
      'policies', v_policies_ok,
      'triggers', v_triggers_ok,
      'privateSchema', v_private_schema_ok,
      'privateTables', v_private_tables_ok,
      'publicDataPermissions', v_public_data_permissions_ok,
      'publicRpcPermissions', v_public_rpc_permissions_ok,
      'privateFunctionPermissions', v_private_function_permissions_ok,
      'securityDefiner', v_security_definer_ok,
      'searchPath', v_search_path_ok,
      'noUnexpectedObjects', v_no_unexpected_objects
    ),
    'automaticExecution', false,
    'publicCardsEnabled', false
  );
end;
$function$;


alter function public.dlkt_info_read_database_readiness() set jit=off;
alter function public.dlkt_info_read_database_readiness() set statement_timeout='12s';

do $post$
declare receipt jsonb:=public.dlkt_info_read_database_readiness();
begin
 if receipt->>'ready' is distinct from 'true' or receipt->>'schemaFingerprint' is distinct from 'af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223'
 or receipt->>'schemaRevision' is distinct from '20261207203000_dlkt_info_reminder_push' then raise exception 'PUSH_READINESS_FAILED %',receipt->'checks'; end if;
end $post$;
commit;
