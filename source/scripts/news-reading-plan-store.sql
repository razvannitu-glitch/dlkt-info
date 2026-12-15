-- Compact immutable traversal receipts. No publisher title, summary, body or translation is retained.
-- Run inside the final v11 -> v12 migration transaction, before its complete readiness replacement.
create table dlkt_info_private.news_reading_plans (
 id text primary key check(id ~ '^[a-f0-9]{64}$'),
 scope_id text not null unique check(scope_id ~ '^[a-f0-9]{64}$'),
 plan jsonb not null,
 expires_at timestamptz not null check(isfinite(expires_at)),
 byte_size integer not null check(byte_size between 1 and 4194304),
 created_at timestamptz not null default clock_timestamp() check(isfinite(created_at)),
 check(dlkt_info_private.history_digest(plan)=id),
 check(scope_id=dlkt_info_private.history_digest(jsonb_build_object('epoch',plan->'epoch','revision',plan->'revision','corpusDigest',plan->'corpusDigest','context',plan->'context','orderVersion',plan->'orderVersion'))),
 check(byte_size=octet_length(plan::text)),
 check(expires_at=(plan->>'expiresAt')::timestamptz)
);
alter table dlkt_info_private.news_reading_plans enable row level security;
revoke all on dlkt_info_private.news_reading_plans from public,anon,authenticated,service_role;
create index news_reading_plans_expiry on dlkt_info_private.news_reading_plans(expires_at);
comment on table dlkt_info_private.news_reading_plans is 'Server-only immutable reading identities/order/URL references. At most4096 live rows and512MiB serialized JSONB,4MiB/plan,5000 originals; fixed1h from startedAt, capped at Today midnight. Same context/corpus reuses its canonical plan. No title, summary, body or account data; no evidence TTL extension.';

create function public.dlkt_info_news_reading_plan(p_action text,p_id text,p_plan jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 n timestamptz:=clock_timestamp(); existing dlkt_info_private.news_reading_plans%rowtype;
 origin dlkt_info_private.news_corpus_epochs%rowtype;
 started timestamptz; deadline timestamptz; source_deadline timestamptz;
 ctx jsonb; g jsonb; s jsonb; src jsonb; nf jsonb; item jsonb; sources jsonb; globals jsonb; locals jsonb;
 category text; primary_category text; scope text; scope_digest text; source_kind text; source_key text; first_key text;
 seen_ids text[]:=array[]::text[]; seen_urls text[]:=array[]::text[]; seen_keys text[]:=array[]::text[]; seen_stories text[]:=array[]::text[];
 categories text[]:=array['other','01000000','02000000','03000000','04000000','05000000','06000000','07000000','08000000','09000000','10000000','11000000','12000000','13000000','14000000','15000000','16000000','17000000'];
 counts jsonb:='{}'::jsonb; primaries jsonb:='{}'::jsonb; coverage jsonb;
 group_count integer:=0; source_count integer:=0; member_count integer; amount integer; bytes integer; rows_count integer; retained_bytes bigint;
 member_ids text[]; ranked boolean; witness boolean; catalogue boolean; previous_key text; citation text;
 field text; package jsonb; round_total integer; round_index integer; group_index integer;
begin
 perform dlkt_info_private.require_public_refresh_writer();
 if p_action is null or p_action not in ('put','read') or p_id is null or p_id !~ '^[a-f0-9]{64}$' then
  raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
 if p_action='read' then
  if p_plan is not null then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
  -- Deliberately no purge, touch, renewal, source acquisition or other write on continuation.
  select plan into item from dlkt_info_private.news_reading_plans where id=p_id and expires_at>n;
  return item;
 end if;
 if p_plan is null or jsonb_typeof(p_plan) is distinct from 'object' or octet_length(p_plan::text)>4194304
  or not dlkt_info_private.history_exact(p_plan,array['version','orderVersion','epoch','revision','corpusDigest','generatedAt','startedAt','expiresAt','context','groups','counts','coverage','articleTotal','day']
   ||case when p_plan?'primaryCounts' then array['primaryCounts'] else array[]::text[] end
   ||case when p_plan?'geographicPackages' then array['geographicPackages'] else array[]::text[] end)
  or p_plan->>'version' is distinct from 'dlkt-news-reading-plan-1'
  or exists(select 1 from unnest(array['version','orderVersion','epoch','corpusDigest','generatedAt','startedAt','expiresAt']) k where jsonb_typeof(p_plan->k) is distinct from 'string')
  or jsonb_typeof(p_plan->'revision') is distinct from 'number' or jsonb_typeof(p_plan->'articleTotal') is distinct from 'number'
  or p_plan->>'orderVersion' !~ '^dlkt-[a-zA-Z0-9._-]{1,123}$'
  or p_plan->>'epoch' !~ '^[1-9][0-9]{0,15}$' or p_plan->>'revision' !~ '^[1-9][0-9]{0,15}$'
  or p_plan->>'corpusDigest' !~ '^[a-f0-9]{64}$'
  or dlkt_info_private.history_stamp(p_plan->>'generatedAt') is not true
  or dlkt_info_private.history_stamp(p_plan->>'startedAt') is not true
  or dlkt_info_private.history_stamp(p_plan->>'expiresAt') is not true
  or jsonb_typeof(p_plan->'groups') is distinct from 'array' or jsonb_array_length(p_plan->'groups')>5000
  or jsonb_typeof(p_plan->'counts') is distinct from 'object' or jsonb_typeof(p_plan->'coverage') is distinct from 'object'
  or p_plan->>'articleTotal' !~ '^(0|[1-9][0-9]{0,3})$'
  or dlkt_info_private.history_digest(p_plan)<>p_id then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
 started:=(p_plan->>'startedAt')::timestamptz; deadline:=(p_plan->>'expiresAt')::timestamptz; ctx:=p_plan->'context';
 if jsonb_typeof(ctx) is distinct from 'object' or not ctx ?& array['language','cityId','filter','pageLease','positionLease']
  or exists(select 1 from jsonb_object_keys(ctx) k where k not in ('language','cityId','filter','pageLease','positionLease','cityConfirmed','neighborhood','geographicHome','countryCode','period','sourceScope','selection'))
  or jsonb_typeof(ctx->'language') is distinct from 'string' or ctx->>'language' not in ('en','ro','fr','es','pt','de','it','nl','pl','tr','ru','uk','ar','he','fa','ur','hi','bn','zh-Hans','zh-Hant','ja','ko','id','ms','vi','th','sw','ta','te','fil')
  or ctx->'pageLease' is distinct from 'true'::jsonb or ctx->'positionLease' is distinct from 'true'::jsonb
  or not (ctx->>'filter'='all' or ctx->>'filter'=any(categories))
  or coalesce(ctx->>'selection','browse')<>'browse' or coalesce(ctx->>'period','recent') not in ('recent','today')
  or coalesce(ctx->>'sourceScope','edition') not in ('all','edition')
  or ctx->'cityId'<>'null'::jsonb and (jsonb_typeof(ctx->'cityId')<>'string' or ctx->>'cityId' !~ '^[1-9][0-9]{0,11}$')
  or ctx?'countryCode' and ctx->'countryCode'<>'null'::jsonb and (jsonb_typeof(ctx->'countryCode')<>'string' or ctx->>'countryCode' !~ '^[A-Z]{2}$')
  or ctx?'cityConfirmed' and jsonb_typeof(ctx->'cityConfirmed')<>'boolean'
  or ctx?'geographicHome' and jsonb_typeof(ctx->'geographicHome')<>'boolean'
  or ctx?'neighborhood' and (ctx->'cityConfirmed'<>'true'::jsonb or ctx->'geographicHome'<>'true'::jsonb or jsonb_typeof(ctx->'neighborhood')<>'string' or length(ctx->>'neighborhood') not between 1 and 120)
  then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
 if coalesce(ctx->>'period','recent')='today' then
  if not dlkt_info_private.history_exact(p_plan->'day',array['date','timeZone','start','end'])
   or jsonb_typeof(p_plan->'day'->'timeZone') is distinct from 'string' or length(p_plan->'day'->>'timeZone')>100
   or dlkt_info_private.history_stamp(p_plan->'day'->>'start') is not true or dlkt_info_private.history_stamp(p_plan->'day'->>'end') is not true then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
  if started<(p_plan->'day'->>'start')::timestamptz or started>=(p_plan->'day'->>'end')::timestamptz
   or deadline<>least(started+interval '1 hour',(p_plan->'day'->>'end')::timestamptz) then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
 elsif p_plan->'day' is distinct from 'null'::jsonb or deadline<>started+interval '1 hour' then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
 if deadline<=n or started>n+interval '5 seconds' then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
 select * into existing from dlkt_info_private.news_reading_plans where id=p_id;
 if found then
  if existing.plan<>p_plan or existing.expires_at<>deadline then raise exception using errcode='55000',message='NEWS_READING_PLAN_IMMUTABLE'; end if;
  return jsonb_build_object('handle',jsonb_build_object('id',existing.id,'digest',existing.id,'expiresAt',existing.plan->>'expiresAt'),'plan',existing.plan);
 end if;
 select * into origin from dlkt_info_private.news_corpus_epochs where fence=(p_plan->>'epoch')::bigint
  and revision=(p_plan->>'revision')::bigint and digest=p_plan->>'corpusDigest' and published_at is not null and expires_at>n for share;
 if not found or p_plan->>'generatedAt'<>origin.corpus->>'generatedAt' or started<origin.generated_at-interval '5 seconds' or started>=origin.expires_at
  then raise exception using errcode='55000',message='NEWS_READING_PLAN_ORIGIN_UNAVAILABLE'; end if;
 select coalesce(jsonb_object_agg(card->>'id',card),'{}'::jsonb) into globals from jsonb_array_elements(origin.corpus->'cards') card;
 select coalesce(jsonb_object_agg(article->>'id',article),'{}'::jsonb) into locals
  from jsonb_array_elements(origin.corpus->'local') city cross join lateral jsonb_array_elements(city->'snapshot'->'articles') article
  where city->'city'->>'id'=ctx->>'cityId';
 foreach category in array categories loop counts:=counts||jsonb_build_object(category,0);primaries:=primaries||jsonb_build_object(category,0);end loop;
 coverage:=case when ctx?'neighborhood' then '{"local":0,"national":0,"international":0,"neighborhood":0}'::jsonb else '{"local":0,"national":0,"international":0}'::jsonb end;
 for g in select value from jsonb_array_elements(p_plan->'groups') loop
  if not dlkt_info_private.history_exact(g,array['key','storyKey','basis','primaryCategory','categories','citationKeys','nf','scope','sources']
   ||case when g?'catalogCity' then array['catalogCity'] else array[]::text[] end||case when g?'eventWitness' then array['eventWitness'] else array[]::text[] end)
   or exists(select 1 from unnest(array['key','storyKey','basis','scope']) k where jsonb_typeof(g->k) is distinct from 'string')
   or jsonb_typeof(g->'primaryCategory') not in ('string','null')
   or jsonb_typeof(g->'sources') is distinct from 'array' or jsonb_array_length(g->'sources') not between 1 and 5000
   or g->>'storyKey' !~ '^story:[a-f0-9]{64}$' or g->>'key'=any(seen_keys) or g->>'storyKey'=any(seen_stories)
   or g->>'basis' not in ('single','matching-headlines','shared-event')
   or (g->>'basis'='single')<>(jsonb_array_length(g->'sources')=1)
   or not coverage ? (g->>'scope') or jsonb_typeof(g->'categories') is distinct from 'array'
   or jsonb_typeof(g->'citationKeys') is distinct from 'array'
   or jsonb_array_length(g->'citationKeys') not between 2 and 2*jsonb_array_length(g->'sources')
   or not dlkt_info_private.history_exact(g->'nf',array['version','development','essential','localReference','relevance','discovered','headline','frontpage','publishedAt','sourceId'])
   or g->'nf'->>'version' is distinct from 'dlkt-nf-1'
   or exists(select 1 from unnest(array['essential','localReference','discovered','frontpage']) k where jsonb_typeof(g->'nf'->k) is distinct from 'boolean')
   or exists(select 1 from unnest(array['development','relevance','headline']) k where jsonb_typeof(g->'nf'->k) is distinct from 'number')
   or g->'nf'->>'development' not in ('0','1','2','3') or g->'nf'->>'relevance' not in ('0','2','4','10','12') or g->'nf'->>'headline' not in ('0','1','2')
   or jsonb_typeof(g->'nf'->'sourceId') is distinct from 'string' or dlkt_info_private.history_stamp(g->'nf'->>'publishedAt') is not true
   then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
  if g?'catalogCity' and (not dlkt_info_private.history_exact(g->'catalogCity',array['id','name','countryCode','sourceId','revision'])
   or exists(select 1 from unnest(array['id','name','countryCode','sourceId','revision']) k where jsonb_typeof(g->'catalogCity'->k) is distinct from 'string')
   or length(g->'catalogCity'->>'name') not between 2 and 100 or g->'catalogCity'->>'revision' !~ '^[a-f0-9]{64}$')
   or g?'eventWitness' and not dlkt_info_private.history_exact(g->'eventWitness',array['kind','id','revision'])
   then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
  previous_key:=null;
  for citation in select value from jsonb_array_elements_text(g->'citationKeys') loop
   if citation !~ '^(publisher|topic):[^[:cntrl:]]+$' or length(citation)>320 or previous_key is not null and citation<=previous_key
    then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;previous_key:=citation;
  end loop;
  previous_key:=null;
  for category in select value from jsonb_array_elements_text(g->'categories') loop
   if not category=any(categories[2:18]) or previous_key is not null and category<=previous_key then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
   counts:=jsonb_set(counts,array[category],to_jsonb((counts->>category)::integer+1));previous_key:=category;
  end loop;
  if jsonb_array_length(g->'categories')=0 then counts:=jsonb_set(counts,array['other'],to_jsonb((counts->>'other')::integer+1));end if;
  primary_category:=coalesce(g->>'primaryCategory',g->'categories'->>0,'other');
  if not primary_category=any(categories) or g->'primaryCategory'<>'null'::jsonb and not g->'categories' ? primary_category then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
  primaries:=jsonb_set(primaries,array[primary_category],to_jsonb((primaries->>primary_category)::integer+1));
  scope:=g->>'scope';coverage:=jsonb_set(coverage,array[scope],to_jsonb((coverage->>scope)::integer+1));
  member_count:=0;ranked:=false;witness:=not g?'eventWitness';catalogue:=not g?'catalogCity';nf:=g->'nf';
  for s in select value from jsonb_array_elements(g->'sources') loop
   if not dlkt_info_private.history_exact(s,array['kind','id','revision','url','publisher','publishedAt','observedAt','expiresAt','immutableDigest'])
    or exists(select 1 from jsonb_each(s) entry where jsonb_typeof(entry.value) is distinct from 'string')
    or s->>'kind' not in ('global','local') or s->>'revision' !~ '^[a-f0-9]{64}$' or s->>'immutableDigest' !~ '^[a-f0-9]{64}$'
    or s->>'id'=any(seen_ids) or s->>'url'=any(seen_urls) or length(s->>'url') not between 1 and 3000
    or s->>'url' !~ '^https?://' or length(s->>'publisher') not between 1 and 300
    or dlkt_info_private.history_stamp(s->>'publishedAt') is not true or dlkt_info_private.history_stamp(s->>'observedAt') is not true or dlkt_info_private.history_stamp(s->>'expiresAt') is not true
    then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
   source_kind:=s->>'kind';source_key:=s->>'id';
   if source_kind='global' then
    src:=globals->source_key;
    if src is null or src->>'contentHash'<>s->>'revision' or src->>'sourceUrl'<>s->>'url' or src->>'publisher'<>s->>'publisher'
     or src->>'date'<>s->>'publishedAt' or src->>'observedAt'<>s->>'observedAt'
     or dlkt_info_private.history_digest(src-'observedAt')<>s->>'immutableDigest'
     then raise exception using errcode='22023',message='NEWS_READING_PLAN_SOURCE_MISMATCH'; end if;
    source_deadline:=least((src->>'observedAt')::timestamptz+interval '1 hour',(src->>'date')::timestamptz+interval '24 hours');
   else
    src:=locals->source_key;
    if src is null or src->>'documentHash'<>s->>'revision' or src->>'url'<>s->>'url' or src->>'publisher'<>s->>'publisher'
     or src->>'publishedAt'<>s->>'publishedAt' or src->>'checkedAt'<>s->>'observedAt'
     or dlkt_info_private.history_digest(src-'checkedAt'-'validUntil')<>s->>'immutableDigest'
     then raise exception using errcode='22023',message='NEWS_READING_PLAN_SOURCE_MISMATCH'; end if;
    source_deadline:=least((src->>'validUntil')::timestamptz,(src->>'publishedAt')::timestamptz+interval '72 hours 0.001 seconds');
   end if;
   if (s->>'expiresAt')::timestamptz<=started or (s->>'expiresAt')::timestamptz>source_deadline then raise exception using errcode='22023',message='NEWS_READING_PLAN_SOURCE_MISMATCH'; end if;
   if member_count=0 then first_key:=(case when source_kind='global' then 'article:' else 'local:' end)||source_key;end if;
   if nf->>'sourceId'=source_key and nf->>'publishedAt'=s->>'publishedAt' and nf->'localReference'=to_jsonb(source_kind='local') then ranked:=true;end if;
   if g->'eventWitness'=jsonb_build_object('kind',source_kind,'id',source_key,'revision',s->>'revision') then witness:=true;end if;
   if g->'catalogCity'->>'sourceId'=source_key and g->'catalogCity'->>'revision'=s->>'revision' then catalogue:=true;end if;
   seen_ids:=array_append(seen_ids,source_key);seen_urls:=array_append(seen_urls,s->>'url');source_count:=source_count+1;member_count:=member_count+1;
   if source_count>5000 then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
  end loop;
  if g->>'key'<>first_key or not ranked or not witness or not catalogue then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
  seen_keys:=array_append(seen_keys,g->>'key');seen_stories:=array_append(seen_stories,g->>'storyKey');group_count:=group_count+1;
 end loop;
 if counts<>p_plan->'counts' or primaries<>coalesce(p_plan->'primaryCounts',p_plan->'counts') or coverage<>p_plan->'coverage' or source_count<>(p_plan->>'articleTotal')::integer
  then raise exception using errcode='22023',message='NEWS_READING_PLAN_COUNTS_INVALID'; end if;
 if ctx->'geographicHome'='true'::jsonb then
  if jsonb_typeof(p_plan->'geographicPackages') is distinct from 'object'
   or not dlkt_info_private.history_exact(p_plan->'geographicPackages',array(select jsonb_object_keys(coverage))) then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID'; end if;
  for field in select jsonb_object_keys(coverage) loop
   package:=p_plan->'geographicPackages'->field;
   if jsonb_typeof(package)<>'array' or jsonb_array_length(package)>group_count or package->>-1='0'
    or exists(select 1 from jsonb_array_elements(package) x where jsonb_typeof(x)<>'number' or x::text !~ '^(0|[1-9]|1[0-8])$')
    or (select coalesce(sum(x::text::integer),0) from jsonb_array_elements(package) x)<>(coverage->>field)::integer
    then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
  end loop;
  group_index:=0;
  for round_index in 0..greatest(group_count-1,0) loop
   round_total:=0;
   foreach field in array array['neighborhood','local','national','international'] loop
    amount:=coalesce((p_plan->'geographicPackages'->field->>round_index)::integer,0);round_total:=round_total+amount;
    if amount>0 then for member_count in 1..amount loop
     if p_plan->'groups'->group_index->>'scope' is distinct from field then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
     group_index:=group_index+1;
    end loop;end if;
   end loop;
   if round_total>18 then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
   exit when group_index=group_count;
   if round_total=0 then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
  end loop;
  if group_index<>group_count then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
 elsif p_plan?'geographicPackages' then raise exception using errcode='22023',message='NEWS_READING_PLAN_INVALID';end if;
 -- JSONB's retained representation, not a smaller incoming JSON spelling, owns the storage budget.
 bytes:=octet_length(p_plan::text);
 scope_digest:=dlkt_info_private.history_digest(jsonb_build_object('epoch',p_plan->'epoch','revision',p_plan->'revision','corpusDigest',p_plan->'corpusDigest','context',ctx,'orderVersion',p_plan->'orderVersion'));
 -- Match collector lock order: lock the committed origin first, then admission storage.
 lock table dlkt_info_private.news_reading_plans in share row exclusive mode;
 select * into existing from dlkt_info_private.news_reading_plans where id=p_id;
 if found then
  if existing.plan<>p_plan or existing.expires_at<>deadline then raise exception using errcode='55000',message='NEWS_READING_PLAN_IMMUTABLE';end if;
  return jsonb_build_object('handle',jsonb_build_object('id',existing.id,'digest',existing.id,'expiresAt',existing.plan->>'expiresAt'),'plan',existing.plan);
 end if;
 delete from dlkt_info_private.news_reading_plans where expires_at<=n;
 select * into existing from dlkt_info_private.news_reading_plans where scope_id=scope_digest;
 if found then
  -- The whole canonical plan is adopted. Neither its first start nor its order is restamped.
  return jsonb_build_object('handle',jsonb_build_object('id',existing.id,'digest',existing.id,'expiresAt',existing.plan->>'expiresAt'),'plan',existing.plan);
 end if;
 select count(*),coalesce(sum(byte_size),0) into rows_count,retained_bytes from dlkt_info_private.news_reading_plans;
 if rows_count>=4096 or retained_bytes+bytes>536870912 then raise exception using errcode='54000',message='NEWS_READING_PLAN_CAPACITY'; end if;
 insert into dlkt_info_private.news_reading_plans(id,scope_id,plan,expires_at,byte_size) values(p_id,scope_digest,p_plan,deadline,bytes);
 return jsonb_build_object('handle',jsonb_build_object('id',p_id,'digest',p_id,'expiresAt',p_plan->>'expiresAt'),'plan',p_plan);
end $$;
revoke all on function public.dlkt_info_news_reading_plan(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.dlkt_info_news_reading_plan(text,text,jsonb) to anon,authenticated,service_role;
comment on function public.dlkt_info_news_reading_plan(text,text,jsonb) is 'Server-only digest-bound traversal receipts under existing writer authentication. No acquisition/translation. put requires exact committed source membership; read never renews retention or writes.';

-- Reuse the existing collector's staging activity for physical cleanup; no new scheduler or service.
create function dlkt_info_private.purge_news_reading_plans() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 delete from dlkt_info_private.news_reading_plans where expires_at<=clock_timestamp();
 return null;
end $$;
revoke all on function dlkt_info_private.purge_news_reading_plans() from public,anon,authenticated,service_role;
create trigger dlkt_info_news_plan_cleanup after insert on dlkt_info_private.news_corpus_epochs
 for each statement execute function dlkt_info_private.purge_news_reading_plans();
