-- Forward-only claim acknowledgement recovery. This is safe only for the
-- exact original claim function. Preserve writer authentication, all grants,
-- signature, owner, lease duration, storage schema and readiness.
do $claim_ack_recovery$
declare
 before_metadata jsonb; after_metadata jsonb;
 before_readiness jsonb; after_readiness jsonb;
begin
 select pg_catalog.to_jsonb(p) into before_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('public.dlkt_info_claim_public_refresh(uuid,jsonb)');
 if before_metadata is null
  or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(before_metadata->>'prosrc','UTF8')),'hex') is distinct from '2f323fe4cf153c19692bc8e00d0cc809a3b54d846495273e4b35738802454135'
  or before_metadata->'proconfig' is distinct from pg_catalog.to_jsonb(array['search_path=""']::text[])
  or before_metadata->>'prosecdef' is distinct from 'true'
  or before_metadata->>'provolatile' is distinct from 'v'
 then raise exception using errcode='55000',message='CLAIM_ACK_RECOVERY_BASELINE_MISMATCH'; end if;
 before_readiness:=public.dlkt_info_read_database_readiness();
 if before_readiness->>'ready' is distinct from 'true'
  or before_readiness->>'schemaFingerprint' is distinct from '77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea'
  or before_readiness->>'schemaRevision' is distinct from '20261214192834_dlkt_info_news_reading_plan'
 then raise exception using errcode='55000',message='CLAIM_ACK_RECOVERY_READINESS_MISMATCH'; end if;

 execute $definition$
create or replace function public.dlkt_info_claim_public_refresh(p_worker_id uuid,p_trigger jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s dlkt_info_private.public_refresh_state%rowtype; n timestamptz:=clock_timestamp();
  slot bigint:=floor(extract(epoch from n)/120)::bigint; token uuid; state text; stamp timestamptz; field text;
begin
  perform dlkt_info_private.require_public_refresh_writer();
  if p_worker_id is null or p_trigger is null or jsonb_typeof(p_trigger)<>'object' then raise exception using errcode='22023',message='PUBLIC_REFRESH_TRIGGER_INVALID'; end if;
  if p_trigger->>'kind'='manual' then
    if (select count(*) from jsonb_object_keys(p_trigger))<>1 then raise exception using errcode='22023',message='PUBLIC_REFRESH_TRIGGER_INVALID'; end if;
  elsif p_trigger->>'kind'='scheduled' then
    foreach field in array array['kind','executionId','scheduleName','scheduledAt','namespace','expression'] loop
      if jsonb_typeof(p_trigger->field) is distinct from 'string' then raise exception using errcode='22023',message='PUBLIC_REFRESH_TRIGGER_INVALID'; end if;
    end loop;
    if (select count(*) from jsonb_object_keys(p_trigger))<>6 or not p_trigger ?& array['kind','executionId','scheduleName','scheduledAt','namespace','expression']
      or jsonb_typeof(p_trigger->'executionId')<>'string' or p_trigger->>'executionId' !~ '^[A-Za-z0-9_.:/-]{1,160}$'
      or p_trigger->>'scheduleName'<>'iceo-daily-top' or p_trigger->>'namespace'<>'default' or p_trigger->>'expression'<>'*/2 * * * *'
      or p_trigger->>'scheduledAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then raise exception using errcode='22023',message='PUBLIC_REFRESH_TRIGGER_INVALID'; end if;
    begin stamp:=(p_trigger->>'scheduledAt')::timestamptz;
    exception when others then raise exception using errcode='22023',message='PUBLIC_REFRESH_TRIGGER_INVALID'; end;
    if not isfinite(stamp) or stamp<n-interval '10 minutes' or stamp>n+interval '60 seconds' then raise exception using errcode='22023',message='PUBLIC_REFRESH_TRIGGER_INVALID'; end if;
  else raise exception using errcode='22023',message='PUBLIC_REFRESH_TRIGGER_INVALID'; end if;
  select * into s from dlkt_info_private.public_refresh_state where singleton for update;
  -- Scheduled duplicate delivery is suppressed across slots while the successful
  -- receipt remains in the bounded history. Failed attempts may retry.
  -- Reconcile only the very same worker's exact, still-live running receipt.
  -- Never extend the lease or give a prior worker a new fence. A retry may
  -- cross the wall-clock slot boundary: use the original durable active slot.
  if exists(select 1 from dlkt_info_private.public_refresh_runs r where r.worker_id=p_worker_id) then
    if s.worker_id is distinct from p_worker_id or s.trigger is distinct from p_trigger
      or s.active_slot is null or s.lease_token is null or s.lease_expires_at is null or s.lease_expires_at<=clock_timestamp()
      or not exists(select 1 from dlkt_info_private.public_refresh_runs r where r.fence=s.fence
        and r.worker_id=p_worker_id and r.slot=s.active_slot and r.trigger=p_trigger and r.outcome='running') then
      raise exception using errcode='55000',message='PUBLIC_REFRESH_CLAIM_REPLAY_UNAVAILABLE';
    end if;
    state:='claimed';slot:=s.active_slot;token:=s.lease_token;
  elsif p_trigger->>'kind'='scheduled' and exists(select 1 from dlkt_info_private.public_refresh_runs r
    where r.outcome='succeeded' and r.trigger->>'kind'='scheduled' and r.trigger->>'executionId'=p_trigger->>'executionId') then state:='complete';
  elsif s.lease_expires_at>n then state:='busy';
  elsif s.successful_slot>=slot then state:='complete';
  elsif s.retry_at>n then state:='backoff';
  else
    if s.lease_token is not null then update dlkt_info_private.public_refresh_runs set outcome='expired',finished_at=n,error='timeout' where fence=s.fence and outcome='running'; end if;
    token:=gen_random_uuid();
    update dlkt_info_private.public_refresh_state set fence=fence+1,worker_id=p_worker_id,lease_token=token,lease_expires_at=n+interval '90 seconds',claimed_at=n,active_slot=slot,trigger=p_trigger,retry_at=null,last_attempt_at=n,
      last_scheduled_attempt_at=case when p_trigger->>'kind'='scheduled' then n else last_scheduled_attempt_at end where singleton returning * into s;
    insert into dlkt_info_private.public_refresh_runs(fence,worker_id,slot,trigger,started_at,outcome) values(s.fence,p_worker_id,slot,p_trigger,n,'running');
    delete from dlkt_info_private.public_refresh_runs where fence not in (select fence from dlkt_info_private.public_refresh_runs order by fence desc limit 720) or started_at<n-interval '7 days';
    state:='claimed';
  end if;
  return jsonb_build_object('version','iceo-refresh-claim-1','state',state,'slot',slot,'fence',s.fence,
    'leaseToken',case when state='claimed' then token end,
    'leaseExpiresAt',case when state='claimed' then to_char(s.lease_expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') end,
    'retryAt',case when state='backoff' then to_char(s.retry_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') when state='busy' then to_char(s.lease_expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') end);
end $$;
 $definition$;

 select pg_catalog.to_jsonb(p) into after_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('public.dlkt_info_claim_public_refresh(uuid,jsonb)');
 if (before_metadata-'prosrc') is distinct from (after_metadata-'prosrc')
  or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(after_metadata->>'prosrc','UTF8')),'hex') is distinct from '61c1dedfa73694c972f8c5d1c22403e8ccb637fd80bd41d488f5e17ced676f60'
 then raise exception using errcode='55000',message='CLAIM_ACK_RECOVERY_METADATA_CHANGED'; end if;
 after_readiness:=public.dlkt_info_read_database_readiness();
 if after_readiness is distinct from before_readiness then raise exception using errcode='55000',message='CLAIM_ACK_RECOVERY_READINESS_CHANGED'; end if;
end;
$claim_ack_recovery$;
