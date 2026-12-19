-- Reconcile the independent local-publisher review deadlines with the existing
-- reviewed TypeScript registry. No rights are extended for B365. No DDL other
-- than the guarded replacement of this private function is permitted.
-- Exact body SHA-256: a5fe5fffe159007b3f09efecaa32d0bcec05ab9b477dfd1f724e589ac193043c -> 73e7100972053001ab6b1e1532a21da3dcb5d2e0963a8bb111492790535d56a6.
do $local_rights_update$
declare
 before_metadata jsonb; after_metadata jsonb;
 before_readiness jsonb; after_readiness jsonb;
begin
 select pg_catalog.to_jsonb(p) into before_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('dlkt_info_private.valid_news_local_article(jsonb,jsonb,timestamptz)');
 if before_metadata is null or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(before_metadata->>'prosrc','UTF8')),'hex') is distinct from 'a5fe5fffe159007b3f09efecaa32d0bcec05ab9b477dfd1f724e589ac193043c'
 then raise exception using errcode='55000',message='LOCAL_NEWS_RIGHTS_BASELINE_MISMATCH'; end if;
 before_readiness:=public.dlkt_info_read_database_readiness();
 if before_readiness->>'ready' is distinct from 'true'
  or before_readiness->>'schemaFingerprint' is distinct from '77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea'
  or before_readiness->>'schemaRevision' is distinct from '20261214192834_dlkt_info_news_reading_plan'
 then raise exception using errcode='55000',message='LOCAL_NEWS_RIGHTS_READINESS_MISMATCH'; end if;
 execute $local_definition$
create or replace function dlkt_info_private.valid_news_local_article(p_article jsonb,p_city jsonb,p_now timestamptz)
returns boolean language plpgsql immutable set search_path='' as $$
declare required text[]:=array['id','sourceId','title','publisher','url','publishedAt','checkedAt','validUntil','topic','cityId','geographyBasis','geoAnchors','documentHash','documentUrl','attribution'];
 field text; source_id text; source_url text; publisher text; attribution text; allowed integer; checked timestamptz; published timestamptz; until_at timestamptz; value text; topic text;
begin
 if jsonb_typeof(p_article) is distinct from 'object' or jsonb_typeof(p_city) is distinct from 'object' or p_now is null or not isfinite(p_now)
  or not p_article ?& required or exists(select 1 from jsonb_object_keys(p_article) key where not(key=any(required||array['summary','byline','licenseUrl'])))
  or p_city->>'id' is distinct from '683506' or p_city->>'countryCode' is distinct from 'RO' or p_city->>'timezone' is distinct from 'Europe/Bucharest'
  then return false; end if;
 foreach field in array required loop
  if field<>'geoAnchors' and jsonb_typeof(p_article->field) is distinct from 'string' then return false; end if;
 end loop;
 source_id:=p_article->>'sourceId';
 if source_id='bucharest-b365' then
  if to_char(p_now at time zone 'UTC','YYYY-MM-DD')>'2026-12-18' then return false; end if;
  source_url:='https://b365.ro/feed/';publisher:='B365';allowed:=250;
  attribution:='Source: B365. Publisher headline and optional short excerpt. Read the original article for its full context.';
  if p_article->>'url' !~ '^https://b365[.]ro/[a-z0-9-]+-[0-9]{4,}/$' or p_article ? 'byline' or p_article ? 'licenseUrl' then return false; end if;
 elsif source_id='bucharest-buletin' then
  if to_char(p_now at time zone 'UTC','YYYY-MM-DD')>'2027-01-18' then return false; end if;
  source_url:='https://buletin.de/bucuresti/feed/';publisher:='Buletin de București';allowed:=500;
  attribution:='Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/';
  -- Existing immutable snapshots use this exact legacy pair. Only their historical encoding is accepted through the previous review cutoff.
  if p_article ? 'licenseUrl' then
   if to_char(p_now at time zone 'UTC','YYYY-MM-DD')>'2026-12-18' then return false; end if;
   if jsonb_typeof(p_article->'licenseUrl') is distinct from 'string' or p_article->>'licenseUrl'<>'https://creativecommons.org/licenses/by/4.0/' then return false; end if;
   attribution:='Source: Buletin de București. CC BY 4.0. Publisher headline and optional excerpt selected from the feed; the excerpt may be shortened. Read the original article.';
  end if;
  if p_article->>'url' !~ '^https://buletin[.]de/bucuresti/[a-z0-9]+(-[a-z0-9]+)+/$'
   or p_article->>'url' in ('https://buletin.de/bucuresti/termeni-si-conditii/','https://buletin.de/bucuresti/politica-de-confidentialitate/')
   or jsonb_typeof(p_article->'byline') is distinct from 'string' or length(p_article->>'byline') not between 4 and 205 or p_article->>'byline' not like 'By %'
   or btrim(substr(p_article->>'byline',4))='' or p_article->>'byline' ~ '[<>[:cntrl:]]' then return false; end if;
 else return false; end if;
 if p_article->>'cityId'<>'683506' or p_article->>'publisher'<>publisher or p_article->>'documentUrl'<>source_url or p_article->>'attribution'<>attribution
  or p_article->>'id'<>'local-news:683506:'||source_id||':'||substr(encode(sha256(convert_to(p_article->>'url','UTF8')),'hex'),1,24)
  or length(p_article->>'url')>2000 or p_article->>'documentHash' !~ '^[a-f0-9]{64}$'
  or length(p_article->>'title') not between 1 and least(300,allowed) or p_article->>'title' ~ '[<>[:cntrl:]]'
  or p_article->>'geographyBasis'<>'article-place-reference' or jsonb_typeof(p_article->'geoAnchors') is distinct from 'array'
  or jsonb_array_length(p_article->'geoAnchors') not between 1 and 6 then return false; end if;
 if p_article ? 'summary' and (jsonb_typeof(p_article->'summary') is distinct from 'string' or length(p_article->>'summary') not between 1 and allowed or p_article->>'summary' ~ '[<>[:cntrl:]]') then return false; end if;
 if length(p_article->>'title')+(case when p_article ? 'summary' then length(p_article->>'summary')+1 else 0 end)>allowed then return false; end if;
 foreach field in array array['publishedAt','checkedAt','validUntil'] loop
  if p_article->>field !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
   or to_char((p_article->>field)::timestamptz at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>p_article->>field then return false; end if;
 end loop;
 checked:=(p_article->>'checkedAt')::timestamptz;published:=(p_article->>'publishedAt')::timestamptz;until_at:=(p_article->>'validUntil')::timestamptz;
 if not isfinite(checked) or not isfinite(published) or checked>p_now+interval '5 seconds' or checked<=p_now-interval '5 minutes'
  or published>p_now+interval '5 minutes' or published<p_now-interval '72 hours' or until_at<>checked+interval '5 minutes' or until_at<=p_now then return false; end if;
 if p_article->'geoAnchors'<>dlkt_info_private.news_local_anchors(p_article->>'title',p_article->>'summary') then return false; end if;
 value:=dlkt_info_private.news_fold((p_article->>'title')||case when p_article ? 'summary' then ' '||(p_article->>'summary') else '' end);
 topic:=case
  when value ~ '\y(termoficare|termoenergetica|apa calda|caldura|avarii|distributie a apei)\y' then 'utilities'
  when value ~ '\y(scoala|scoli|liceu|liceul|elevi|gradinita|gradinite|universitate|educatie)\y' then 'education'
  when value ~ '\y(deseuri|mediu|spatii verzi|poluare|garda de mediu)\y' then 'environment'
  when value ~ '\y(agresiune|arest|incendiu|evacuare|accident|politisti|politia)\y' then 'safety'
  when value ~ '\y(metrorex|metrou|magistrala|tramvai|autobuz|trafic|transport|trenuri|statie)\y' then 'transport'
  when value ~ '\y(festival|concert|eveniment|spectacol|targ|craciun)\y' then 'events'
  when value ~ '\y(muzeu|teatru|expozitie|cultura|cinema)\y' then 'culture'
  when value ~ '\y(preturi|salarii|locuri de munca|afaceri|economie)\y' then 'economy' else 'city' end;
 return p_article->>'topic'=topic;
exception when others then return false;
end $$;
$local_definition$;
 select pg_catalog.to_jsonb(p) into after_metadata from pg_catalog.pg_proc p
 where p.oid=pg_catalog.to_regprocedure('dlkt_info_private.valid_news_local_article(jsonb,jsonb,timestamptz)');
 if (before_metadata-'prosrc') is distinct from (after_metadata-'prosrc')
 then raise exception using errcode='55000',message='LOCAL_NEWS_RIGHTS_METADATA_CHANGED'; end if;
 if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(after_metadata->>'prosrc','UTF8')),'hex') is distinct from '73e7100972053001ab6b1e1532a21da3dcb5d2e0963a8bb111492790535d56a6'
 then raise exception using errcode='55000',message='LOCAL_NEWS_RIGHTS_BODY_MISMATCH'; end if;
 after_readiness:=public.dlkt_info_read_database_readiness();
 if after_readiness is distinct from before_readiness
 then raise exception using errcode='55000',message='LOCAL_NEWS_RIGHTS_READINESS_CHANGED'; end if;
end;
$local_rights_update$;
