-- Forward-only defense in depth for current and future geographic generations.
-- Legacy receipts remain readable/immutable. Check each declared category,
-- publisher and topic across *all* scopes in the round before admission.
-- No new tables, grants, indexes, readiness revision or network dependency.
-- The per-round keys are bounded by the existing 5000-original/18-group caps;
-- one distinct aggregate for multi-group rounds, not pairwise comparisons.
do $reading_plan_round_integrity$
declare
 before_metadata jsonb; after_metadata jsonb;
 before_readiness jsonb; after_readiness jsonb;
 before_body text; candidate_body text; definition text; replacement text;
begin
 select pg_catalog.to_jsonb(p) into before_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('public.dlkt_info_news_reading_plan(text,text,jsonb)');
 if before_metadata is null
  or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(before_metadata->>'prosrc','UTF8')),'hex') is distinct from 'af0ee8f24425d342f533339759f56676eebf77098ce2b5f85544efdbc6ee2530'
  or before_metadata->'proconfig' is distinct from pg_catalog.to_jsonb(array['search_path=""']::text[])
  or before_metadata->>'prosecdef' is distinct from 'true'
  or before_metadata->>'provolatile' is distinct from 'v'
 then raise exception using errcode='55000',message='NEWS_READING_PLAN_ROUND_BASELINE_MISMATCH'; end if;
 before_readiness:=public.dlkt_info_read_database_readiness();
 if before_readiness->>'ready' is distinct from 'true'
  or before_readiness->>'schemaFingerprint' is distinct from '77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea'
  or before_readiness->>'schemaRevision' is distinct from '20261214192834_dlkt_info_news_reading_plan'
 then raise exception using errcode='55000',message='NEWS_READING_PLAN_ROUND_READINESS_MISMATCH'; end if;

 -- Exact before/after fingerprints protect the whole function. Modify only
 -- the geographic validation block; preserve every other byte of its body.
 before_body:=before_metadata->>'prosrc';
 candidate_body:=before_body;

 candidate_body:=pg_catalog.replace(candidate_body,$old1$ field text; package jsonb; round_total integer; round_index integer; group_index integer;$old1$,$new1$ field text; package jsonb; round_total integer; round_index integer; group_index integer;
 strict_rounds boolean; round_keys text[];$new1$);
 candidate_body:=pg_catalog.replace(candidate_body,$old2$  group_index:=0;
  for round_index in 0..greatest(group_count-1,0) loop
   round_total:=0;$old2$,$new2$  strict_rounds:=(p_plan->>'orderVersion') ~ '-geo([2-9][0-9]|[1-9][0-9]{2,})$';
  group_index:=0;
  for round_index in 0..greatest(group_count-1,0) loop
   round_total:=0;round_keys:=array[]::text[];$new2$);
 candidate_body:=pg_catalog.replace(candidate_body,$old3$     if p_plan->'groups'->group_index->>'scope' is distinct from field then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
     group_index:=group_index+1;$old3$,$new3$     g:=p_plan->'groups'->group_index;
     if g->>'scope' is distinct from field then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
     if strict_rounds then
      round_keys:=round_keys||array['category:'||coalesce(g->>'primaryCategory',g->'categories'->>0,'other')]
       ||array(select value from pg_catalog.jsonb_array_elements_text(g->'citationKeys'));
     end if;
     group_index:=group_index+1;$new3$);
 candidate_body:=pg_catalog.replace(candidate_body,$old4$   if round_total>18 then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
   exit when group_index=group_count;$old4$,$new4$   if round_total>18 then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
   if strict_rounds and round_total>1 and pg_catalog.cardinality(round_keys)<>(select pg_catalog.count(distinct k.key collate pg_catalog."C") from pg_catalog.unnest(round_keys) k(key))
    then raise exception using errcode='22023',message='NEWS_READING_PLAN_ROUND_CONFLICT';end if;
   exit when group_index=group_count;$new4$);

 if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(candidate_body,'UTF8')),'hex') is distinct from '567d2d5514e7ff70689351169e19e0ef23bc791c43b7731439132d5783b79234'
 then raise exception using errcode='55000',message='NEWS_READING_PLAN_ROUND_PATCH_MISMATCH'; end if;
 definition:=pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure('public.dlkt_info_news_reading_plan(text,text,jsonb)'));
 replacement:=pg_catalog.replace(definition,before_body,candidate_body);
 if replacement is not distinct from definition then raise exception using errcode='55000',message='NEWS_READING_PLAN_ROUND_DEFINITION_MISMATCH'; end if;
 execute replacement;

 select pg_catalog.to_jsonb(p) into after_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('public.dlkt_info_news_reading_plan(text,text,jsonb)');
 if (before_metadata-'prosrc') is distinct from (after_metadata-'prosrc')
  or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(after_metadata->>'prosrc','UTF8')),'hex') is distinct from '567d2d5514e7ff70689351169e19e0ef23bc791c43b7731439132d5783b79234'
 then raise exception using errcode='55000',message='NEWS_READING_PLAN_ROUND_METADATA_CHANGED'; end if;
 after_readiness:=public.dlkt_info_read_database_readiness();
 if after_readiness is distinct from before_readiness then raise exception using errcode='55000',message='NEWS_READING_PLAN_ROUND_READINESS_CHANGED'; end if;
end;
$reading_plan_round_integrity$;
