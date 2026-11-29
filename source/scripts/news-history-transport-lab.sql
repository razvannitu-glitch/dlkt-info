-- INTEGRATION LAB ONLY: do not apply as a production migration.
-- Exposed SQL invoker wrappers call fixed, pre-parsed private definer routines.
-- The private schema remains inaccessible to API roles. Every privileged
-- operation independently authenticates an expiring machine-only capability.
-- No service_role key, account JWT, collector writer or source grant is reused.

create table dlkt_info_private.news_history_worker_key_lab (
 singleton boolean primary key default true check(singleton),
 key_hash text not null check(key_hash ~ '^[a-f0-9]{64}$'),
 enabled boolean not null default false,
 expires_at timestamptz not null check(isfinite(expires_at))
);
alter table dlkt_info_private.news_history_worker_key_lab enable row level security;
revoke all on dlkt_info_private.news_history_worker_key_lab from public,anon,authenticated,service_role;

create function dlkt_info_private.history_require_worker_lab()
returns void language plpgsql security invoker set search_path='' as $$
declare supplied text; credential dlkt_info_private.news_history_worker_key_lab%rowtype;
begin
 begin
  supplied:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-dlkt-news-history-write','');
 exception when others then
  raise exception using errcode='42501',message='HISTORY_WORKER_DENIED';
 end;
 if supplied !~ '^[A-Za-z0-9_-]{43}$' then
  raise exception using errcode='42501',message='HISTORY_WORKER_DENIED';
 end if;
 select * into credential from dlkt_info_private.news_history_worker_key_lab where singleton for share;
 if not found or not credential.enabled or credential.expires_at<=clock_timestamp()
  or credential.key_hash<>encode(sha256(convert_to(supplied,'UTF8')),'hex')
 then raise exception using errcode='42501',message='HISTORY_WORKER_DENIED'; end if;
end $$;

create function dlkt_info_private.history_worker_pending_lab(p_limit integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform dlkt_info_private.history_require_worker_lab();
 return dlkt_info_private.history_pending_epochs_lab(p_limit);
end $$;

create function dlkt_info_private.history_worker_epoch_lab(p_epoch bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e dlkt_info_private.news_corpus_epochs%rowtype; n timestamptz:=clock_timestamp();
begin
 perform dlkt_info_private.history_require_worker_lab();
 if p_epoch is null or p_epoch not between 1 and 9007199254740991
 then raise exception using errcode='22023',message='HISTORY_EPOCH_INVALID'; end if;
 select * into e from dlkt_info_private.news_corpus_epochs
 where fence=p_epoch and revision is not null and published_at<=n and expires_at>n
  and revision>coalesce((select max(r.revision) from dlkt_info_private.news_history_receipts_lab r),0);
 if not found then return null; end if;
 return jsonb_build_object('version','dlkt-news-epoch-1','epoch',e.fence::text,'revision',e.revision,
  'generatedAt',e.corpus->>'generatedAt','publishedAt',to_char(e.published_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'expiresAt',to_char(e.expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'digest',e.digest,'corpus',e.corpus);
end $$;

create function dlkt_info_private.history_worker_capture_lab(p_batch jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform dlkt_info_private.history_require_worker_lab();
 return dlkt_info_private.history_capture_lab(p_batch);
end $$;

create function dlkt_info_private.history_worker_purge_lab()
returns integer language plpgsql security definer set search_path='' as $$
begin
 perform dlkt_info_private.history_require_worker_lab();
 return dlkt_info_private.history_purge_lab();
end $$;

-- PostgreSQL's parsed SQL body (not a dynamic query or a quoted SQL string)
-- binds each public invoker wrapper to exactly one private routine.
create function public.dlkt_info_history_pending_lab(p_limit integer)
returns jsonb language sql security invoker set search_path=''
return dlkt_info_private.history_worker_pending_lab(p_limit);

create function public.dlkt_info_history_epoch_lab(p_epoch bigint)
returns jsonb language sql security invoker set search_path=''
return dlkt_info_private.history_worker_epoch_lab(p_epoch);

create function public.dlkt_info_history_capture_lab(p_batch jsonb)
returns jsonb language sql security invoker set search_path=''
return dlkt_info_private.history_worker_capture_lab(p_batch);

create function public.dlkt_info_history_purge_lab()
returns integer language sql security invoker set search_path=''
return dlkt_info_private.history_worker_purge_lab();

revoke all on function dlkt_info_private.history_require_worker_lab(),dlkt_info_private.history_worker_pending_lab(integer),
 dlkt_info_private.history_worker_epoch_lab(bigint),dlkt_info_private.history_worker_capture_lab(jsonb),dlkt_info_private.history_worker_purge_lab()
 from public,anon,authenticated,service_role;
revoke all on function public.dlkt_info_history_pending_lab(integer),public.dlkt_info_history_epoch_lab(bigint),
 public.dlkt_info_history_capture_lab(jsonb),public.dlkt_info_history_purge_lab()
 from public,anon,authenticated,service_role;
-- Do not grant USAGE on the private schema or any table. An anon API caller
-- can only use the bound invoker wrappers; the private definer routines check
-- the machine capability, even if a future operator changes schema ACLs.
grant execute on function dlkt_info_private.history_worker_pending_lab(integer),dlkt_info_private.history_worker_epoch_lab(bigint),
 dlkt_info_private.history_worker_capture_lab(jsonb),dlkt_info_private.history_worker_purge_lab() to anon;
grant execute on function public.dlkt_info_history_pending_lab(integer),public.dlkt_info_history_epoch_lab(bigint),
 public.dlkt_info_history_capture_lab(jsonb),public.dlkt_info_history_purge_lab() to anon;
