-- Seven independently observed corpus-stage failures correlated with
-- PostgreSQL statement_timeout errors. The anonymous PostgREST role keeps its
-- existing three-second limit; only the authenticated-by-writer-header stage
-- RPC may use six seconds, within its existing eight-second client deadline.
-- Preserve the exact function body, grants, owner, signature and v12 readiness.
do $stage_timeout_update$
declare
 before_metadata jsonb; after_metadata jsonb;
 before_readiness jsonb; after_readiness jsonb;
begin
 select pg_catalog.to_jsonb(p) into before_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('public.dlkt_info_stage_news_corpus(uuid,bigint,jsonb,text,jsonb)');
 if before_metadata is null
  or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(before_metadata->>'prosrc','UTF8')),'hex') is distinct from 'd87856e74045901170126efddbcf6763272b8e7527952c1268ba9f4e79ff6c17'
  or before_metadata->'proconfig' is distinct from pg_catalog.to_jsonb(array['search_path=""']::text[])
  or before_metadata->>'prosecdef' is distinct from 'true'
 then raise exception using errcode='55000',message='STAGE_RPC_TIMEOUT_BASELINE_MISMATCH'; end if;
 before_readiness:=public.dlkt_info_read_database_readiness();
 if before_readiness->>'ready' is distinct from 'true'
  or before_readiness->>'schemaFingerprint' is distinct from '77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea'
  or before_readiness->>'schemaRevision' is distinct from '20261214192834_dlkt_info_news_reading_plan'
 then raise exception using errcode='55000',message='STAGE_RPC_TIMEOUT_READINESS_MISMATCH'; end if;

 execute $definition$alter function public.dlkt_info_stage_news_corpus(uuid,bigint,jsonb,text,jsonb) set statement_timeout to '6s'$definition$;

 select pg_catalog.to_jsonb(p) into after_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('public.dlkt_info_stage_news_corpus(uuid,bigint,jsonb,text,jsonb)');
 if (before_metadata-'proconfig') is distinct from (after_metadata-'proconfig')
  or after_metadata->'proconfig' is distinct from pg_catalog.to_jsonb(array['search_path=""','statement_timeout=6s']::text[])
 then raise exception using errcode='55000',message='STAGE_RPC_TIMEOUT_METADATA_CHANGED'; end if;
 after_readiness:=public.dlkt_info_read_database_readiness();
 if after_readiness is distinct from before_readiness then raise exception using errcode='55000',message='STAGE_RPC_TIMEOUT_READINESS_CHANGED'; end if;
end;
$stage_timeout_update$;
