-- Renew only the existing B365 quotation scope through 2027-01-18.
-- Primary review on 2026-12-19: /despre-noi/ and /termeni-si-conditii/
-- retain the 250-character quotation limit; robots and exact RSS verified.
-- Preserve the publisher, canonical feed, city, geography, quota, attribution,
-- rights of the other local sources, signatures, privileges and readiness.
do $b365_rights_renewal$
declare
 signature constant text:='dlkt_info_private.valid_news_local_article(jsonb,jsonb,timestamptz)';
 before_metadata jsonb; after_metadata jsonb;
 before_readiness jsonb;
 before_body text; candidate_body text; definition text; replacement text;
begin
 select pg_catalog.to_jsonb(p) into before_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure(signature);
 if before_metadata is null
  or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(before_metadata->>'prosrc','UTF8')),'hex') is distinct from 'ce2aa9cbddb9bf1dfc949eebc46bf819e90b3a79871c146ec73cc79446c1b622'
  or before_metadata->'proconfig' is distinct from pg_catalog.to_jsonb(array['search_path=""']::text[])
  or before_metadata->>'prosecdef' is distinct from 'false'
  or before_metadata->>'provolatile' is distinct from 'i'
 then raise exception using errcode='55000',message='B365_RIGHTS_BASELINE_MISMATCH'; end if;
 before_readiness:=public.dlkt_info_read_database_readiness();
 if before_readiness->>'ready' is distinct from 'true'
  or before_readiness->>'schemaFingerprint' is distinct from '77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea'
  or before_readiness->>'schemaRevision' is distinct from '20261214192834_dlkt_info_news_reading_plan'
 then raise exception using errcode='55000',message='B365_RIGHTS_READINESS_MISMATCH'; end if;

 -- Match the source-specific branch, never the Buletin legacy licence cutoff.
 before_body:=before_metadata->>'prosrc';
 candidate_body:=pg_catalog.replace(before_body,$old$if source_id='bucharest-b365' and p_city->>'id'='683506' then
  if to_char(p_now at time zone 'UTC','YYYY-MM-DD')>'2026-12-18' then return false; end if;$old$,$new$if source_id='bucharest-b365' and p_city->>'id'='683506' then
  if to_char(p_now at time zone 'UTC','YYYY-MM-DD')>'2027-01-18' then return false; end if;$new$);
 if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(candidate_body,'UTF8')),'hex') is distinct from 'dc244aa08a2cd7962946b8f2461a1a86e41eb84c65ee4e88a3a9cd09bd2f137b'
 then raise exception using errcode='55000',message='B365_RIGHTS_PATCH_MISMATCH'; end if;
 definition:=pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(signature));
 replacement:=pg_catalog.replace(definition,before_body,candidate_body);
 if replacement is not distinct from definition then raise exception using errcode='55000',message='B365_RIGHTS_DEFINITION_MISMATCH'; end if;
 execute replacement;

 select pg_catalog.to_jsonb(p) into after_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure(signature);
 if (before_metadata-'prosrc') is distinct from (after_metadata-'prosrc')
  or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(after_metadata->>'prosrc','UTF8')),'hex') is distinct from 'dc244aa08a2cd7962946b8f2461a1a86e41eb84c65ee4e88a3a9cd09bd2f137b'
 then raise exception using errcode='55000',message='B365_RIGHTS_METADATA_CHANGED'; end if;
 if public.dlkt_info_read_database_readiness() is distinct from before_readiness
 then raise exception using errcode='55000',message='B365_RIGHTS_READINESS_CHANGED'; end if;
end;
$b365_rights_renewal$;
