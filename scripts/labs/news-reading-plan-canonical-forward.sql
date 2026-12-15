-- Guarded canonical calculation update with exact baseline and readiness checks.
-- Forward candidate; atomic statement, with the original v12 readiness contract preserved.
-- The body change is explicit: 272f02c7b4656bef01f57347fee399d3d22ce3bcdd5ead37027ec0a31146fb0b -> 44ce7de8ae8150c1d04bc09369ff1648bb08c392080c8225183642bceb64a22f.
do $canonical_update$
declare
 before_metadata jsonb; after_metadata jsonb;
 before_readiness jsonb; after_readiness jsonb;
begin
 select pg_catalog.to_jsonb(p) into before_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('dlkt_info_private.history_canonical(jsonb)');
 if before_metadata is null or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(before_metadata->>'prosrc','UTF8')),'hex') is distinct from '272f02c7b4656bef01f57347fee399d3d22ce3bcdd5ead37027ec0a31146fb0b'
 then raise exception using errcode='55000',message='HISTORY_CANONICAL_BASELINE_MISMATCH'; end if;
 before_readiness:=public.dlkt_info_read_database_readiness();
 if before_readiness->>'ready' is distinct from 'true'
  or before_readiness->>'schemaFingerprint' is distinct from '77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea'
  or before_readiness->>'schemaRevision' is distinct from '20261214192834_dlkt_info_news_reading_plan'
 then raise exception using errcode='55000',message='HISTORY_CANONICAL_READINESS_MISMATCH'; end if;
 execute $canonical_definition$
create or replace function dlkt_info_private.history_canonical(p jsonb)
returns text language plpgsql immutable strict security invoker set search_path='' as $$
declare result text;
begin
 case jsonb_typeof(p)
 when 'object' then
  select '{'||coalesce(string_agg(to_jsonb(k)::text||':'||case when jsonb_typeof(v) in ('object','array') then dlkt_info_private.history_canonical(v) else v::text end,',' order by k collate "C"),'')||'}'
   into result from jsonb_each(p) as e(k,v);
 when 'array' then
  select '['||coalesce(string_agg(case when jsonb_typeof(v) in ('object','array') then dlkt_info_private.history_canonical(v) else v::text end,',' order by i),'')||']'
   into result from jsonb_array_elements(p) with ordinality as a(v,i);
 else result:=p::text;
 end case;
 return result;
end $$;
$canonical_definition$;
 select pg_catalog.to_jsonb(p) into after_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('dlkt_info_private.history_canonical(jsonb)');
 if (before_metadata-'prosrc') is distinct from (after_metadata-'prosrc')
 then raise exception using errcode='55000',message='HISTORY_CANONICAL_METADATA_CHANGED'; end if;
 if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(after_metadata->>'prosrc','UTF8')),'hex') is distinct from '44ce7de8ae8150c1d04bc09369ff1648bb08c392080c8225183642bceb64a22f'
 then raise exception using errcode='55000',message='HISTORY_CANONICAL_BODY_MISMATCH'; end if;
 after_readiness:=public.dlkt_info_read_database_readiness();
 if after_readiness is distinct from before_readiness
 then raise exception using errcode='55000',message='HISTORY_CANONICAL_READINESS_CHANGED'; end if;
end;
$canonical_update$;
