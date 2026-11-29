-- Permanent history archive storage and machine transport.
-- Additive, empty by default. Schema manifest v10 attestation follows separately.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
do $history_preflight$ begin
 if (public.dlkt_info_read_database_readiness()->>'ready')::boolean is distinct from true
 or public.dlkt_info_read_database_readiness()->>'schemaFingerprint' is distinct from 'fc6df8a25190ef8c4b4f906873a3015b7aa805e21ce1a44f9117b8eefeed3b91'
 or to_regclass('dlkt_info_private.news_history_latest') is not null
 or to_regclass('dlkt_info_private.news_history_latest_lab') is not null
 then raise exception 'HISTORY_SCHEMA_BASELINE_MISMATCH';end if;
end $history_preflight$;
-- Permanent private archive storage; no direct Data API access.
-- Requires the existing committed news_corpus_epochs table.
-- No extension, public object, grant, cron, or modification to the live corpus.

-- Canonical JSON for the finite archive projection contract (ASCII object keys,
-- bounded strings, arrays, null/boolean and safe integral numeric fields).
create function dlkt_info_private.history_canonical(p jsonb)
returns text language plpgsql immutable strict security invoker set search_path='' as $$
declare result text;
begin
 case jsonb_typeof(p)
 when 'object' then
  select '{'||coalesce(string_agg(to_jsonb(k)::text||':'||dlkt_info_private.history_canonical(v),',' order by k collate "C"),'')||'}'
   into result from jsonb_each(p) as e(k,v);
 when 'array' then
  select '['||coalesce(string_agg(dlkt_info_private.history_canonical(v),',' order by i),'')||']'
   into result from jsonb_array_elements(p) with ordinality as a(v,i);
 else result:=p::text;
 end case;
 return result;
end $$;

create function dlkt_info_private.history_digest(p jsonb)
returns text language sql immutable strict security invoker set search_path='' as $$
 select encode(sha256(convert_to(dlkt_info_private.history_canonical(p),'UTF8')),'hex')
$$;

create function dlkt_info_private.history_exact(p jsonb, keys text[])
returns boolean language sql immutable strict security invoker set search_path='' as $$
 select case when jsonb_typeof(p)<>'object' then false
 else p ?& keys and not exists(select 1 from jsonb_object_keys(p) k where not(k=any(keys))) end
$$;

create function dlkt_info_private.history_stamp(p text)
returns boolean language plpgsql immutable strict security invoker set search_path='' as $$
begin
 return p ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
  and to_char(p::timestamptz at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')=p;
exception when others then return false;
end $$;

-- Admin-reviewed decision only. A matching TypeScript decision is independently
-- required on read. The separate source-review cutoff can shorten, never extend,
-- the licensed interval. No real approval rows are included.
create table dlkt_info_private.news_history_rights (
 grant_id text primary key check(grant_id ~ '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$'),
 decision jsonb not null,
 decision_digest text generated always as (dlkt_info_private.history_digest(decision)) stored,
 source_review_until timestamptz not null check(isfinite(source_review_until)),
 revoked_at timestamptz check(revoked_at is null or isfinite(revoked_at)),
 check(octet_length(decision::text)<=16384),
 check(dlkt_info_private.history_exact(decision,array['id','revision','kind','publisher','origin','pathPrefix','sourceIds','evidenceUrl','reviewedAt','expiresAt','retentionApproved','commercialHistoricalDisplayApproved','fields'])),
 check(decision->>'id'=grant_id),
 check(decision->'retentionApproved'='true'::jsonb and decision->'commercialHistoricalDisplayApproved'='true'::jsonb),
 check(decision->>'fields'='original-title-link-metadata'),
 check((decision->>'kind') in ('global','local')),
 check(jsonb_typeof(decision->'revision')='number' and decision->>'revision' ~ '^[1-9][0-9]{0,15}$'),
 check(decision->>'origin' ~ '^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
 check(decision->>'pathPrefix' ~ '^/([a-zA-Z0-9._~-]+/)*$' and decision->>'pathPrefix' !~ '/[.]{1,2}/'),
 check(jsonb_typeof(decision->'sourceIds')='array' and jsonb_array_length(decision->'sourceIds') between 1 and 8),
 check(dlkt_info_private.history_stamp(decision->>'reviewedAt') is true and dlkt_info_private.history_stamp(decision->>'expiresAt') is true),
 check((decision->>'reviewedAt')::timestamptz<(decision->>'expiresAt')::timestamptz)
);

-- Receipts have counts and digests only. One per committed epoch; exact replays
-- are harmless, changed replays or out-of-order batches are denied.
create table dlkt_info_private.news_history_receipts (
 fence bigint primary key check(fence between 1 and 9007199254740991),
 revision bigint not null unique check(revision between 1 and 9007199254740991),
 epoch_digest text not null check(epoch_digest ~ '^[a-f0-9]{64}$'),
 batch_digest text not null check(batch_digest ~ '^[a-f0-9]{64}$'),
 captured_at timestamptz not null check(isfinite(captured_at)),
 considered integer not null check(considered between 0 and 5000),
 admitted integer not null check(admitted between 0 and considered)
);
create index history_receipts_expiry on dlkt_info_private.news_history_receipts(captured_at);

-- One latest captured record per exact canonical URL; never duplicate an epoch.
-- A conflicting same-epoch URL rejects the atomic capture. A newer correction
-- replaces the older record even if it changes the calendar publication day.
create table dlkt_info_private.news_history_latest (
 url_hash text primary key check(url_hash ~ '^[a-f0-9]{64}$'),
 source_url text not null check(length(source_url) between 1 and 3000),
 revision bigint not null check(revision between 1 and 9007199254740991),
 published_at timestamptz not null check(isfinite(published_at)),
 expires_at timestamptz not null check(isfinite(expires_at)),
 city_id text check(city_id is null or city_id ~ '^[1-9][0-9]{0,11}$'),
 grant_id text not null references dlkt_info_private.news_history_rights(grant_id) on delete cascade,
 grant_digest text not null check(grant_digest ~ '^[a-f0-9]{64}$'),
 record jsonb not null check(octet_length(record::text)<=16384),
 check(expires_at>published_at and expires_at<=published_at+interval '216 hours'),
 check(url_hash=encode(sha256(convert_to(source_url,'UTF8')),'hex'))
);
create index history_latest_day on dlkt_info_private.news_history_latest(published_at desc,url_hash collate "C");
create index history_latest_expiry on dlkt_info_private.news_history_latest(expires_at);
create index history_latest_grant on dlkt_info_private.news_history_latest(grant_id);
alter table dlkt_info_private.news_history_rights enable row level security;
alter table dlkt_info_private.news_history_receipts enable row level security;
alter table dlkt_info_private.news_history_latest enable row level security;
revoke all on dlkt_info_private.news_history_rights,dlkt_info_private.news_history_receipts,dlkt_info_private.news_history_latest from public,anon,authenticated,service_role;

create function dlkt_info_private.history_purge()
returns integer language plpgsql security invoker set search_path='' as $$
declare n timestamptz:=clock_timestamp(); removed integer;
begin
 -- Serialize with capture and operator decisions. Keep a single lock order.
 lock table dlkt_info_private.news_history_rights in share mode;
 lock table dlkt_info_private.news_history_receipts in share row exclusive mode;
 lock table dlkt_info_private.news_history_latest in share row exclusive mode;
 delete from dlkt_info_private.news_history_latest r
 where r.expires_at<=n or not exists(
  select 1 from dlkt_info_private.news_history_rights g
  where g.grant_id=r.grant_id and g.decision_digest=r.grant_digest and (g.revoked_at is null or g.revoked_at>n)
   and (g.decision->>'expiresAt')::timestamptz>n and g.source_review_until>n and r.expires_at<=g.source_review_until);
 get diagnostics removed=row_count;
 delete from dlkt_info_private.news_history_receipts where captured_at<=n-interval '216 hours';
 return removed;
end $$;

-- Only the trusted collector-side database adapter may invoke this private
-- function, once separately authorized and integrated. It cannot accept a
-- visitor-selected corpus, original text, new grant, or forged epoch receipt.
create function dlkt_info_private.history_capture(p jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 n timestamptz:=clock_timestamp(); captured timestamptz; published timestamptz; deadline timestamptz;
 e dlkt_info_private.news_corpus_epochs%rowtype;
 old_receipt dlkt_info_private.news_history_receipts%rowtype;
 prior dlkt_info_private.news_history_latest%rowtype;
 g dlkt_info_private.news_history_rights%rowtype;
 r jsonb; original jsonb; source jsonb; expected jsonb; global_index jsonb; local_index jsonb;
 fence_id bigint; rev bigint; batch text; url text; key text; scope_city text;
 admitted integer; considered integer; matches integer;
begin
 if p is null or octet_length(p::text)>16777216 or not dlkt_info_private.history_exact(p,array['epoch','revision','epochDigest','capturedAt','considered','admitted','omitted','records'])
  or jsonb_typeof(p->'epoch') is distinct from 'string' or p->>'epoch' !~ '^[1-9][0-9]{0,15}$'
  or jsonb_typeof(p->'revision') is distinct from 'number' or p->>'revision' !~ '^[1-9][0-9]{0,15}$'
  or jsonb_typeof(p->'epochDigest') is distinct from 'string' or p->>'epochDigest' !~ '^[a-f0-9]{64}$'
  or dlkt_info_private.history_stamp(p->>'capturedAt') is not true
  or jsonb_typeof(p->'records') is distinct from 'array'
  or jsonb_typeof(p->'considered') is distinct from 'number' or p->>'considered' !~ '^[0-9]{1,4}$'
  or jsonb_typeof(p->'admitted') is distinct from 'number' or p->>'admitted' !~ '^[0-9]{1,4}$'
  or jsonb_typeof(p->'omitted') is distinct from 'number' or p->>'omitted' !~ '^[0-9]{1,4}$'
 then raise exception using errcode='22023',message='HISTORY_CAPTURE_INVALID'; end if;
 fence_id:=(p->>'epoch')::bigint; rev:=(p->>'revision')::bigint; captured:=(p->>'capturedAt')::timestamptz;
 considered:=(p->>'considered')::integer; admitted:=(p->>'admitted')::integer;
 if fence_id>9007199254740991 or rev>9007199254740991 or considered>5000 or admitted<>jsonb_array_length(p->'records')
  or admitted>considered or (p->>'omitted')::integer<>considered-admitted or captured>n
 then raise exception using errcode='22023',message='HISTORY_CAPTURE_INVALID'; end if;
 batch:=dlkt_info_private.history_digest(p);
 perform dlkt_info_private.history_purge();
 select * into old_receipt from dlkt_info_private.news_history_receipts where fence=fence_id;
 if found then
  if old_receipt.batch_digest<>batch or old_receipt.revision<>rev then raise exception using errcode='55000',message='HISTORY_CAPTURE_IMMUTABLE'; end if;
  return jsonb_build_object('epoch',fence_id::text,'revision',rev,'considered',considered,'admitted',admitted,'omitted',considered-admitted,'epochDigest',old_receipt.epoch_digest,'batchDigest',batch,'replayed',true);
 end if;
 if exists(select 1 from dlkt_info_private.news_history_receipts where revision>=rev)
 then raise exception using errcode='55000',message='HISTORY_CAPTURE_ORDER'; end if;
 if (select count(*) from dlkt_info_private.news_history_receipts)>=8192
 then raise exception using errcode='54000',message='HISTORY_RECEIPT_CAPACITY'; end if;

 select * into e from dlkt_info_private.news_corpus_epochs where fence=fence_id and revision=rev and digest=p->>'epochDigest'
  and published_at is not null and expires_at>n for share;
 if not found or captured<date_trunc('milliseconds',e.published_at) or captured>=e.expires_at
 then raise exception using errcode='55000',message='HISTORY_EPOCH_NOT_COMMITTED'; end if;
 -- Never skip an earlier still-retained committed epoch. Missing/expired epochs
 -- are not evidence of full coverage and are not recreated.
 if exists(select 1 from dlkt_info_private.news_corpus_epochs candidate
  where candidate.revision is not null and candidate.published_at<=n and candidate.expires_at>n
   and candidate.revision<rev and candidate.revision>coalesce((select max(r.revision) from dlkt_info_private.news_history_receipts r),0))
 then raise exception using errcode='55000',message='HISTORY_CAPTURE_ORDER'; end if;
 if considered<>jsonb_array_length(e.corpus->'cards')+
  coalesce((select sum(jsonb_array_length(v->'snapshot'->'articles')) from jsonb_array_elements(e.corpus->'local') a(v)),0)
 then raise exception using errcode='22023',message='HISTORY_COUNT_INVALID'; end if;
 if (select count(distinct v->'original'->>'sourceUrl') from jsonb_array_elements(p->'records') a(v))<>admitted
 then raise exception using errcode='22023',message='HISTORY_DUPLICATE_ORIGINAL'; end if;

 -- Build bounded original indexes once; never scan a whole corpus per card.
 select coalesce(jsonb_object_agg(v->>'id',v),'{}'::jsonb) into global_index from jsonb_array_elements(e.corpus->'cards') a(v);
 select coalesce(jsonb_object_agg(a.v->>'id',a.v),'{}'::jsonb) into local_index
 from jsonb_array_elements(e.corpus->'local') l(v)
 cross join lateral jsonb_array_elements(l.v->'snapshot'->'articles') a(v);

 -- A newer committed observation that cannot be admitted must not leave
 -- a superseded earlier record visible. Missing URLs are NOT deletions:
 -- the live corpus is intentionally windowed and partial.
 with seen_urls as (
  select v->>'sourceUrl' as url from jsonb_array_elements(e.corpus->'cards') a(v)
  union
  select a.v->>'url' as url from jsonb_array_elements(e.corpus->'local') l(v)
   cross join lateral jsonb_array_elements(l.v->'snapshot'->'articles') a(v)
 ), admitted_urls as (
  select v->'original'->>'sourceUrl' as url from jsonb_array_elements(p->'records') a(v)
 )
 delete from dlkt_info_private.news_history_latest old
 using seen_urls seen
 where old.url_hash=encode(sha256(convert_to(seen.url,'UTF8')),'hex') and old.source_url=seen.url
  and old.revision<rev and not exists(select 1 from admitted_urls approved where approved.url=seen.url);

 for r in select v from jsonb_array_elements(p->'records') a(v) loop
  if octet_length(r::text)>16384 or not dlkt_info_private.history_exact(r,array['version','original','epoch','epochRevision','epochDigest','capturedAt','expiresAt','grantId','grantDigest','digest'])
   or r->>'version' is distinct from 'dlkt-news-history-1' or r->'epoch' is distinct from p->'epoch'
   or r->'epochRevision' is distinct from p->'revision' or r->'epochDigest' is distinct from p->'epochDigest' or r->'capturedAt' is distinct from p->'capturedAt'
   or dlkt_info_private.history_stamp(r->>'expiresAt') is not true
   or r->>'digest' is distinct from dlkt_info_private.history_digest(r-'digest')
  then raise exception using errcode='22023',message='HISTORY_RECORD_INVALID'; end if;
  original:=r->'original';
  if not dlkt_info_private.history_exact(original,array['kind','id','originalRevision','title','publisher','sourceUrl','sourceIds','publishedAt','sourceCheckedAt','sourceEditionLanguage','cityId','category','attribution','byline','licenseUrl'])
   or (original->'category'<>'null'::jsonb and (jsonb_typeof(original->'category')<>'string' or original->>'category' !~ '^(0[1-9]|1[0-7])000000$'))
   or (original->'sourceEditionLanguage'<>'null'::jsonb and (jsonb_typeof(original->'sourceEditionLanguage')<>'string' or original->>'sourceEditionLanguage' !~ '^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8}){0,3}$'))
   or dlkt_info_private.history_stamp(original->>'publishedAt') is not true or dlkt_info_private.history_stamp(original->>'sourceCheckedAt') is not true
   or (original->>'sourceCheckedAt')::timestamptz>captured or (original->>'publishedAt')::timestamptz>captured
  then raise exception using errcode='22023',message='HISTORY_ORIGINAL_INVALID'; end if;
  if original->>'kind'='global' then
   source:=global_index->(original->>'id');
   if source is null or source->>'kind'<>'publication' or source->>'dateLabel'<>'Published'
   then raise exception using errcode='22023',message='HISTORY_ORIGINAL_NOT_COMMITTED'; end if;
   expected:=jsonb_build_object('kind','global','id',source->'id','originalRevision',source->'contentHash','title',source->'title','publisher',source->'publisher',
    'sourceUrl',source->'sourceUrl','sourceIds',source->'sourceIds','publishedAt',source->'date','sourceCheckedAt',source->'observedAt',
    'cityId',null,'attribution',source->'attribution','byline',source->'byline','licenseUrl',source->'licenseUrl');
  elsif original->>'kind'='local' then
   source:=local_index->(original->>'id');
   if source is null then raise exception using errcode='22023',message='HISTORY_ORIGINAL_NOT_COMMITTED'; end if;
   expected:=jsonb_build_object('kind','local','id',source->'id','originalRevision',source->'documentHash','title',source->'title','publisher',source->'publisher',
    'sourceUrl',source->'url','sourceIds',jsonb_build_array(source->'sourceId'),'publishedAt',source->'publishedAt','sourceCheckedAt',source->'checkedAt',
    'cityId',source->'cityId','attribution',source->'attribution','byline',source->'byline','licenseUrl',source->'licenseUrl');
  else raise exception using errcode='22023',message='HISTORY_ORIGINAL_INVALID';
  end if;
  if original-ARRAY['category','sourceEditionLanguage'] is distinct from expected
  then raise exception using errcode='22023',message='HISTORY_ORIGINAL_SUBSTITUTION'; end if;

  -- Category and edition-language are derived metadata from the typed server
  -- projector; the eventual adapter must revalidate them via news-history.ts.
  -- All original publisher fields above must match the committed epoch exactly.
  url:=original->>'sourceUrl'; published:=(original->>'publishedAt')::timestamptz; scope_city:=original->>'cityId';
  select count(*) into matches from dlkt_info_private.news_history_rights rights
   where rights.decision->>'kind'=original->>'kind' and rights.decision->>'publisher'=original->>'publisher'
    and left(url,length((rights.decision->>'origin')||(rights.decision->>'pathPrefix')))=(rights.decision->>'origin')||(rights.decision->>'pathPrefix')
    and (rights.decision->'sourceIds') @> (original->'sourceIds')
    and (rights.decision->>'reviewedAt')::timestamptz<=captured and (rights.decision->>'expiresAt')::timestamptz>n
    and rights.source_review_until>n and (rights.revoked_at is null or rights.revoked_at>n);
  select * into g from dlkt_info_private.news_history_rights where grant_id=r->>'grantId';
  if matches<>1 or not found or g.decision_digest is distinct from r->>'grantDigest'
   or g.decision->>'kind' is distinct from original->>'kind' or g.decision->>'publisher' is distinct from original->>'publisher'
   or left(url,length((g.decision->>'origin')||(g.decision->>'pathPrefix'))) is distinct from (g.decision->>'origin')||(g.decision->>'pathPrefix')
   or not ((g.decision->'sourceIds') @> (original->'sourceIds')) or (g.decision->>'reviewedAt')::timestamptz>captured
   or (g.revoked_at is not null and g.revoked_at<=n)
  then raise exception using errcode='42501',message='HISTORY_RIGHTS_DENIED'; end if;
  deadline:=least(published+interval '216 hours',(g.decision->>'expiresAt')::timestamptz,g.source_review_until);
  if deadline<=n or deadline is distinct from (r->>'expiresAt')::timestamptz
  then raise exception using errcode='42501',message='HISTORY_RETENTION_DENIED'; end if;
  key:=encode(sha256(convert_to(url,'UTF8')),'hex');
  select * into prior from dlkt_info_private.news_history_latest where url_hash=key;
  if found and (prior.source_url<>url or prior.revision>=rev) then raise exception using errcode='55000',message='HISTORY_REVISION_CONFLICT'; end if;
  insert into dlkt_info_private.news_history_latest(url_hash,source_url,revision,published_at,expires_at,city_id,grant_id,grant_digest,record)
   values(key,url,rev,published,deadline,scope_city,g.grant_id,g.decision_digest,r)
   on conflict(url_hash) do update set source_url=excluded.source_url,revision=excluded.revision,published_at=excluded.published_at,
    expires_at=excluded.expires_at,city_id=excluded.city_id,grant_id=excluded.grant_id,grant_digest=excluded.grant_digest,record=excluded.record;
 end loop;
 if (select count(*) from dlkt_info_private.news_history_latest)>45000
 then raise exception using errcode='54000',message='HISTORY_RECORD_CAPACITY'; end if;
 insert into dlkt_info_private.news_history_receipts values(fence_id,rev,e.digest,batch,captured,considered,admitted);
 return jsonb_build_object('epoch',fence_id::text,'revision',rev,'considered',considered,'admitted',admitted,'omitted',considered-admitted,'epochDigest',e.digest,'batchDigest',batch,'replayed',false);
end $$;

-- Private, bounded keyset read. A trusted adapter must bind city to its reviewed
-- zone and enforce a stable cursor revision before exposing a public endpoint.
-- This lab does not certify day coverage or supply a public read route.
create function dlkt_info_private.history_page(p_day date,p_zone text,p_city text,p_limit integer,p_after_published timestamptz default null,p_after_hash text default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare n timestamptz:=statement_timestamp(); today date; a timestamptz; b timestamptz; items jsonb;
begin
 if p_day is null or not isfinite(p_day) or p_zone is null or length(p_zone)>80 or p_limit is null or p_limit not between 1 and 50
  or (p_city is null and p_zone<>'UTC') or (p_city is not null and p_city !~ '^[1-9][0-9]{0,11}$')
  or (p_after_published is null)<>(p_after_hash is null)
  or (p_after_hash is not null and p_after_hash !~ '^[a-f0-9]{64}$')
  or not exists(select 1 from pg_timezone_names where name=p_zone)
 then raise exception using errcode='22023',message='HISTORY_PAGE_INVALID'; end if;
 today:=(n at time zone p_zone)::date;
 if p_day>=today or p_day<today-7 then raise exception using errcode='22023',message='HISTORY_DATE_INVALID'; end if;
 a:=p_day::timestamp at time zone p_zone;b:=(p_day+1)::timestamp at time zone p_zone;
 if a>=b or (p_after_published is not null and (not isfinite(p_after_published) or p_after_published<a or p_after_published>=b))
 then raise exception using errcode='22023',message='HISTORY_CURSOR_INVALID'; end if;
 select coalesce(jsonb_agg(x.record order by x.published_at desc,x.url_hash collate "C"),'[]'::jsonb) into items
 from(
  select r.record,r.published_at,r.url_hash from dlkt_info_private.news_history_latest r
  join dlkt_info_private.news_history_rights g on g.grant_id=r.grant_id and g.decision_digest=r.grant_digest
  where r.published_at>=a and r.published_at<b and (r.city_id is null or r.city_id=p_city)
   and r.expires_at>n and g.source_review_until>n and r.expires_at<=g.source_review_until
   and (g.decision->>'expiresAt')::timestamptz>n and (g.revoked_at is null or g.revoked_at>n)
   and (p_after_published is null or r.published_at<p_after_published or (r.published_at=p_after_published and r.url_hash collate "C">p_after_hash collate "C"))
  order by r.published_at desc,r.url_hash collate "C" limit p_limit
 ) x;
 return items;
end $$;

revoke all on function dlkt_info_private.history_canonical(jsonb),dlkt_info_private.history_digest(jsonb),dlkt_info_private.history_exact(jsonb,text[]),dlkt_info_private.history_stamp(text),
 dlkt_info_private.history_purge(),dlkt_info_private.history_capture(jsonb),dlkt_info_private.history_page(date,text,text,integer,timestamptz,text)
 from public,anon,authenticated,service_role;


-- A separate bounded archive worker reads committed references, never claims
-- the live acquisition lease and never receives uncommitted/staged content.
create function dlkt_info_private.history_pending_epochs(p_limit integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare n timestamptz:=statement_timestamp(); result jsonb;
begin
 if p_limit is null or p_limit not between 1 and 8 then
  raise exception using errcode='22023',message='HISTORY_PENDING_LIMIT_INVALID';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('epoch',e.fence::text,'revision',e.revision,'digest',e.digest,
  'expiresAt',to_char(e.expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) order by e.revision),'[]'::jsonb)
 into result from (
  select candidate.fence,candidate.revision,candidate.digest,candidate.expires_at
  from dlkt_info_private.news_corpus_epochs candidate
  where candidate.revision is not null and candidate.published_at<=n and candidate.expires_at>n
   and candidate.revision>coalesce((select max(r.revision) from dlkt_info_private.news_history_receipts r),0)
  order by candidate.revision limit p_limit
 ) e;
 return result;
end $$;

revoke all on function dlkt_info_private.history_pending_epochs(integer) from public,anon,authenticated,service_role;


-- Permanent archive transport; disabled until an independently provisioned key is enabled.
-- Exposed SQL invoker wrappers call fixed, pre-parsed private definer routines.
-- No existing schema privilege is expanded. Every privileged
-- operation independently authenticates an expiring machine-only capability.
-- No service_role key, account JWT, collector writer or source grant is reused.

create table dlkt_info_private.news_history_worker_key (
 singleton boolean primary key default true check(singleton),
 key_hash text not null check(key_hash ~ '^[a-f0-9]{64}$'),
 enabled boolean not null default false,
 expires_at timestamptz not null check(isfinite(expires_at))
);
alter table dlkt_info_private.news_history_worker_key enable row level security;
revoke all on dlkt_info_private.news_history_worker_key from public,anon,authenticated,service_role;

create function dlkt_info_private.history_require_worker()
returns void language plpgsql security invoker set search_path='' as $$
declare supplied text; credential dlkt_info_private.news_history_worker_key%rowtype;
begin
 begin
  supplied:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-dlkt-news-history-write','');
 exception when others then
  raise exception using errcode='42501',message='HISTORY_WORKER_DENIED';
 end;
 if supplied !~ '^[A-Za-z0-9_-]{43}$' then
  raise exception using errcode='42501',message='HISTORY_WORKER_DENIED';
 end if;
 select * into credential from dlkt_info_private.news_history_worker_key where singleton for share;
 if not found or not credential.enabled or credential.expires_at<=clock_timestamp()
  or credential.key_hash<>encode(sha256(convert_to(supplied,'UTF8')),'hex')
 then raise exception using errcode='42501',message='HISTORY_WORKER_DENIED'; end if;
end $$;

create function dlkt_info_private.history_worker_pending(p_limit integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform dlkt_info_private.history_require_worker();
 return dlkt_info_private.history_pending_epochs(p_limit);
end $$;

create function dlkt_info_private.history_worker_epoch(p_epoch bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e dlkt_info_private.news_corpus_epochs%rowtype; n timestamptz:=clock_timestamp();
begin
 perform dlkt_info_private.history_require_worker();
 if p_epoch is null or p_epoch not between 1 and 9007199254740991
 then raise exception using errcode='22023',message='HISTORY_EPOCH_INVALID'; end if;
 select * into e from dlkt_info_private.news_corpus_epochs
 where fence=p_epoch and revision is not null and published_at<=n and expires_at>n
  and revision>coalesce((select max(r.revision) from dlkt_info_private.news_history_receipts r),0);
 if not found then return null; end if;
 return jsonb_build_object('version','dlkt-news-epoch-1','epoch',e.fence::text,'revision',e.revision,
  'generatedAt',e.corpus->>'generatedAt','publishedAt',to_char(e.published_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'expiresAt',to_char(e.expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'digest',e.digest,'corpus',e.corpus);
end $$;

create function dlkt_info_private.history_worker_capture(p_batch jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform dlkt_info_private.history_require_worker();
 return dlkt_info_private.history_capture(p_batch);
end $$;

create function dlkt_info_private.history_worker_purge()
returns integer language plpgsql security definer set search_path='' as $$
begin
 perform dlkt_info_private.history_require_worker();
 return dlkt_info_private.history_purge();
end $$;

-- PostgreSQL's parsed SQL body (not a dynamic query or a quoted SQL string)
-- binds each public invoker wrapper to exactly one private routine.
create function public.dlkt_info_history_pending(p_limit integer)
returns jsonb language sql security invoker set search_path=''
return dlkt_info_private.history_worker_pending(p_limit);

create function public.dlkt_info_history_epoch(p_epoch bigint)
returns jsonb language sql security invoker set search_path=''
return dlkt_info_private.history_worker_epoch(p_epoch);

create function public.dlkt_info_history_capture(p_batch jsonb)
returns jsonb language sql security invoker set search_path=''
return dlkt_info_private.history_worker_capture(p_batch);

create function public.dlkt_info_history_purge()
returns integer language sql security invoker set search_path=''
return dlkt_info_private.history_worker_purge();

revoke all on function dlkt_info_private.history_require_worker(),dlkt_info_private.history_worker_pending(integer),
 dlkt_info_private.history_worker_epoch(bigint),dlkt_info_private.history_worker_capture(jsonb),dlkt_info_private.history_worker_purge()
 from public,anon,authenticated,service_role;
revoke all on function public.dlkt_info_history_pending(integer),public.dlkt_info_history_epoch(bigint),
 public.dlkt_info_history_capture(jsonb),public.dlkt_info_history_purge()
 from public,anon,authenticated,service_role;
-- Do not grant USAGE on the private schema or any table. An anon API caller
-- can only use the bound invoker wrappers; the private definer routines check
-- the machine capability, even if a future operator changes schema ACLs.
grant execute on function dlkt_info_private.history_worker_pending(integer),dlkt_info_private.history_worker_epoch(bigint),
 dlkt_info_private.history_worker_capture(jsonb),dlkt_info_private.history_worker_purge() to anon;
grant execute on function public.dlkt_info_history_pending(integer),public.dlkt_info_history_epoch(bigint),
 public.dlkt_info_history_capture(jsonb),public.dlkt_info_history_purge() to anon;

do $history_storage_guard$ begin
 if exists(select 1 from dlkt_info_private.news_history_worker_key) or exists(select 1 from dlkt_info_private.news_history_rights)
 or exists(select 1 from dlkt_info_private.news_history_latest) or exists(select 1 from dlkt_info_private.news_history_receipts)
 or has_schema_privilege('anon','dlkt_info_private','USAGE') then raise exception 'HISTORY_NOT_DISABLED';end if;
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='dlkt_info_private' and c.relname in ('news_history_rights','news_history_receipts','news_history_latest','news_history_worker_key') and c.relrowsecurity)<>4 then raise exception 'HISTORY_RLS_MISMATCH';end if;
 if exists(select 1 from unnest(array['anon','authenticated','service_role']) r cross join unnest(array['news_history_rights','news_history_receipts','news_history_latest','news_history_worker_key']) t where has_table_privilege(r,'dlkt_info_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')) then raise exception 'HISTORY_TABLE_ACL_MISMATCH';end if;
end $history_storage_guard$;
commit;
