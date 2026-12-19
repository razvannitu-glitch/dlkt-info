-- Register the reviewed Osaka municipal press feed alongside the existing Bucharest
-- registry without changing any wire schema, grants, writer authority or readiness.
-- Guard and atomically replace only the three existing function bodies; historical
-- empty/single-city epochs and the independent Bucharest rights cutoffs are preserved.
-- dlkt_info_private.valid_news_local_article(jsonb,jsonb,timestamptz)
-- Body SHA-256: 73e7100972053001ab6b1e1532a21da3dcb5d2e0963a8bb111492790535d56a6 -> ce2aa9cbddb9bf1dfc949eebc46bf819e90b3a79871c146ec73cc79446c1b622.
-- dlkt_info_private.valid_news_corpus(jsonb,timestamptz)
-- Body SHA-256: d9ac11f5fcc437264fb1202601d55631b48a2d7da593ef0cdf82004362a1a24e -> 081ca7e17c2753c1458dd98877a5adec1bc89935905ca9cd8a49710bdae09c4b.
-- public.dlkt_info_find_news_corpus_article(text,text,text,bigint)
-- Body SHA-256: 86b8abdd061578dca19d4738fa6dc80a77291cde167c1dd427b06512c9694060 -> f3a79a89ca7023395a675131a3379fd7b55fd1d163db8f645bb21915054d2843.
do $reviewed_local_multicity$
declare
 before_metadata jsonb[]; after_metadata jsonb[];
 before_readiness jsonb; after_readiness jsonb;
 signature text; i integer;
 signatures text[]:=array[
  'dlkt_info_private.valid_news_local_article(jsonb,jsonb,timestamptz)',
  'dlkt_info_private.valid_news_corpus(jsonb,timestamptz)',
  'public.dlkt_info_find_news_corpus_article(text,text,text,bigint)'
 ];
 before_hashes text[]:=array[
  '73e7100972053001ab6b1e1532a21da3dcb5d2e0963a8bb111492790535d56a6',
  'd9ac11f5fcc437264fb1202601d55631b48a2d7da593ef0cdf82004362a1a24e',
  '86b8abdd061578dca19d4738fa6dc80a77291cde167c1dd427b06512c9694060'
 ];
 after_hashes text[]:=array[
  'ce2aa9cbddb9bf1dfc949eebc46bf819e90b3a79871c146ec73cc79446c1b622',
  '081ca7e17c2753c1458dd98877a5adec1bc89935905ca9cd8a49710bdae09c4b',
  'f3a79a89ca7023395a675131a3379fd7b55fd1d163db8f645bb21915054d2843'
 ];
begin
 before_metadata:='{}';
 foreach signature in array signatures loop
  before_metadata:=array_append(before_metadata,(select pg_catalog.to_jsonb(p) from pg_catalog.pg_proc p where p.oid=pg_catalog.to_regprocedure(signature)));
 end loop;
 for i in 1..array_length(signatures,1) loop
  if before_metadata[i] is null or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(before_metadata[i]->>'prosrc','UTF8')),'hex') is distinct from before_hashes[i]
  then raise exception using errcode='55000',message='REVIEWED_LOCAL_MULTICITY_BASELINE_MISMATCH',detail=signatures[i]; end if;
 end loop;
 before_readiness:=public.dlkt_info_read_database_readiness();
 if before_readiness->>'ready' is distinct from 'true'
  or before_readiness->>'schemaFingerprint' is distinct from '77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea'
  or before_readiness->>'schemaRevision' is distinct from '20261214192834_dlkt_info_news_reading_plan'
 then raise exception using errcode='55000',message='REVIEWED_LOCAL_MULTICITY_READINESS_MISMATCH'; end if;
 execute $definition_1$
create or replace function dlkt_info_private.valid_news_local_article(p_article jsonb,p_city jsonb,p_now timestamptz)
returns boolean language plpgsql immutable set search_path='' as $$
declare required text[]:=array['id','sourceId','title','publisher','url','publishedAt','checkedAt','validUntil','topic','cityId','geographyBasis','geoAnchors','documentHash','documentUrl','attribution'];
 field text; source_id text; source_url text; publisher text; attribution text; allowed integer; checked timestamptz; published timestamptz; until_at timestamptz; value text; topic text;
begin
 if jsonb_typeof(p_article) is distinct from 'object' or jsonb_typeof(p_city) is distinct from 'object' or p_now is null or not isfinite(p_now)
  or not p_article ?& required or exists(select 1 from jsonb_object_keys(p_article) key where not(key=any(required||array['summary','byline','licenseUrl'])))
  or not ((p_city->>'id' is not distinct from '683506' and p_city->>'countryCode' is not distinct from 'RO' and p_city->>'timezone' is not distinct from 'Europe/Bucharest')
    or (p_city->>'id' is not distinct from '1853909' and p_city->>'countryCode' is not distinct from 'JP' and p_city->>'timezone' is not distinct from 'Asia/Tokyo'))
  then return false; end if;
 foreach field in array required loop
  if field<>'geoAnchors' and jsonb_typeof(p_article->field) is distinct from 'string' then return false; end if;
 end loop;
 source_id:=p_article->>'sourceId';
 if source_id='bucharest-b365' and p_city->>'id'='683506' then
  if to_char(p_now at time zone 'UTC','YYYY-MM-DD')>'2026-12-18' then return false; end if;
  source_url:='https://b365.ro/feed/';publisher:='B365';allowed:=250;
  attribution:='Source: B365. Publisher headline and optional short excerpt. Read the original article for its full context.';
  if p_article->>'url' !~ '^https://b365[.]ro/[a-z0-9-]+-[0-9]{4,}/$' or p_article ? 'byline' or p_article ? 'licenseUrl' then return false; end if;
 elsif source_id='bucharest-buletin' and p_city->>'id'='683506' then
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
 elsif source_id='osaka-city-press' and p_city->>'id'='1853909' then
  if to_char(p_now at time zone 'UTC','YYYY-MM-DD')>'2027-01-18' then return false; end if;
  source_url:='https://www.city.osaka.lg.jp/hodoshiryo/rss.xml';publisher:='City of Osaka';allowed:=300;
  attribution:='Source: City of Osaka (大阪市ホームページ). CC BY 4.0. Original publisher headline; read the linked original for full context.';
  if p_article->>'url' !~ '^https://www[.]city[.]osaka[.]lg[.]jp/hodoshiryo/[a-z0-9_]+/[0-9]{10}[.]html$'
   or p_article ? 'summary' or jsonb_typeof(p_article->'byline') is distinct from 'string' or p_article->>'byline' is distinct from 'City of Osaka'
   or jsonb_typeof(p_article->'licenseUrl') is distinct from 'string' or p_article->>'licenseUrl' is distinct from 'https://creativecommons.org/licenses/by/4.0/' then return false; end if;
 else return false; end if;
 if p_article->>'cityId'<>(p_city->>'id') or p_article->>'publisher'<>publisher or p_article->>'documentUrl'<>source_url or p_article->>'attribution'<>attribution
  or p_article->>'id'<>'local-news:'||(p_city->>'id')||':'||source_id||':'||substr(encode(sha256(convert_to(p_article->>'url','UTF8')),'hex'),1,24)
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
 if source_id='osaka-city-press' then
  return p_article->'geoAnchors'='["大阪市"]'::jsonb and strpos(p_article->>'title','大阪市')>0 and p_article->>'topic'='city';
 end if;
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
$definition_1$;
 execute $definition_2$
create or replace function dlkt_info_private.valid_news_corpus(p_corpus jsonb,p_now timestamptz)
returns boolean language plpgsql stable set search_path='' as $$
declare generated timestamptz; item jsonb; article jsonb; city jsonb; snapshot jsonb; source jsonb; city_ids text[]:='{}'; source_ids text[]; total integer;
  projected_sources jsonb; probe jsonb; count_articles bigint; expected_feed text; expected_publisher text; expected_terms text; source_id text;
begin
 if jsonb_typeof(p_corpus) is distinct from 'object' or p_now is null or not isfinite(p_now)
  or octet_length(p_corpus::text)>8388608 or not p_corpus ?& array['version','orderVersion','generatedAt','cards','sources','local']
  or (select count(*) from jsonb_object_keys(p_corpus))<>6
  or p_corpus->>'version' is distinct from 'dlkt-news-corpus-1' or p_corpus->>'orderVersion' is distinct from 'iptc17-rounds-started-20261122'
  or jsonb_typeof(p_corpus->'generatedAt') is distinct from 'string'
  or p_corpus->>'generatedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
  or jsonb_typeof(p_corpus->'cards') is distinct from 'array' or jsonb_typeof(p_corpus->'sources') is distinct from 'array'
  or jsonb_typeof(p_corpus->'local') is distinct from 'array' or jsonb_array_length(p_corpus->'local')>2 then return false; end if;
 generated:=(p_corpus->>'generatedAt')::timestamptz;
 if not isfinite(generated) or generated<p_now-interval '5 minutes' or generated>p_now+interval '5 seconds'
  or to_char(generated at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>p_corpus->>'generatedAt' then return false; end if;
 total:=jsonb_array_length(p_corpus->'cards');if total>5000 then return false; end if;
 -- Reuse the current registry validator without duplicating its reviewed source catalog.
 select coalesce(jsonb_agg(s||jsonb_build_object('count',0)),'[]'::jsonb) into projected_sources from jsonb_array_elements(p_corpus->'sources') s;
 probe:=jsonb_build_object('version','iceo-primary-mesh-1','product','dlkt-info','productVersion','news-corpus-1','mode','current-source-records','generatedAt',p_corpus->>'generatedAt',
  'state','partial','sources',projected_sources,'cards','[]'::jsonb,'conflictCount',0,'duplicateCount',0,'deltaAvailable',false,'scheduledDelivery',false,'accountPersistence',false,'coverage','[]'::jsonb);
 if not dlkt_info_private.valid_public_refresh_snapshot(probe,p_now) then return false; end if;
 if (select count(distinct c->>'id') from jsonb_array_elements(p_corpus->'cards') c)<>total
  or (select count(distinct c->>'identity') from jsonb_array_elements(p_corpus->'cards') c)<>total
  or (select count(distinct c->>'sourceUrl') from jsonb_array_elements(p_corpus->'cards') c)<>total then return false; end if;
 for article in select value from jsonb_array_elements(p_corpus->'cards') loop
  if not dlkt_info_private.valid_share_archive_card(article) or article->>'kind'<>'publication' or article->>'dateLabel'<>'Published'
   or article->>'sourceState' not in ('verified','partial') or (article->>'date')::timestamptz>generated
   or (article->>'date')::timestamptz<=generated-interval '24 hours'
   or (article->>'observedAt')::timestamptz>generated+interval '5 minutes'
   or (article->>'observedAt')::timestamptz<=generated-interval '1 hour' then return false; end if;
  for source_id in select jsonb_array_elements_text(article->'sourceIds') loop
   if not exists(select 1 from jsonb_array_elements(p_corpus->'sources') s where s->>'id'=source_id and s->>'state'<>'unavailable') then return false; end if;
  end loop;
 end loop;
 for source in select value from jsonb_array_elements(p_corpus->'sources') loop
  if jsonb_typeof(source->'count') is distinct from 'number' or source->>'count' !~ '^[0-9]+$'
   or (source->>'count')::numeric<>(select count(*) from jsonb_array_elements(p_corpus->'cards') c where c->'sourceIds' ? (source->>'id')) then return false; end if;
 end loop;
 for item in select value from jsonb_array_elements(p_corpus->'local') loop
  if jsonb_typeof(item) is distinct from 'object' or not item ?& array['city','snapshot'] or (select count(*) from jsonb_object_keys(item))<>2 then return false; end if;
  city:=item->'city';snapshot:=item->'snapshot';
  if jsonb_typeof(city) is distinct from 'object' or not city ?& array['id','name','countryCode','country','region','lat','lon','timezone'] or (select count(*) from jsonb_object_keys(city))<>8
   or not ((city->>'id' is not distinct from '683506' and city->>'countryCode' is not distinct from 'RO' and city->>'timezone' is not distinct from 'Europe/Bucharest')
    or city='{"id":"1853909","name":"Osaka","countryCode":"JP","country":"Japan","region":"Osaka","lat":34.6938,"lon":135.5011,"timezone":"Asia/Tokyo"}'::jsonb)
   or city->>'id'=any(city_ids) or jsonb_typeof(city->'name') is distinct from 'string' or length(city->>'name') not between 1 and 200
   or jsonb_typeof(city->'country') is distinct from 'string' or length(city->>'country') not between 1 and 120
   or jsonb_typeof(city->'region') is distinct from 'string' or length(city->>'region')>200
   or jsonb_typeof(city->'lat') is distinct from 'number' or (city->>'lat')::numeric not between -90 and 90
   or jsonb_typeof(city->'lon') is distinct from 'number' or (city->>'lon')::numeric not between -180 and 180
   or jsonb_typeof(snapshot) is distinct from 'object' or not snapshot ?& array['articles','sources'] or (select count(*) from jsonb_object_keys(snapshot))<>2
   or jsonb_typeof(snapshot->'articles') is distinct from 'array' or jsonb_typeof(snapshot->'sources') is distinct from 'array'
   or jsonb_array_length(snapshot->'sources')<>(case when city->>'id'='1853909' then 1 else 2 end) then return false; end if;
  city_ids:=array_append(city_ids,city->>'id');total:=total+jsonb_array_length(snapshot->'articles');if total>5000 then return false; end if;
  if (select count(distinct a->>'id') from jsonb_array_elements(snapshot->'articles') a)<>jsonb_array_length(snapshot->'articles')
   or (select count(distinct a->>'url') from jsonb_array_elements(snapshot->'articles') a)<>jsonb_array_length(snapshot->'articles') then return false; end if;
  for article in select value from jsonb_array_elements(snapshot->'articles') loop
   if not dlkt_info_private.valid_news_local_article(article,city,generated) then return false; end if;
  end loop;
  source_ids:='{}';
  for source in select value from jsonb_array_elements(snapshot->'sources') loop
   if jsonb_typeof(source) is distinct from 'object' or not source ?& array['sourceId','publisher','feedUrl','termsUrl','state','checkedAt','count','rejected','error']
    or (select count(*) from jsonb_object_keys(source))<>9 or jsonb_typeof(source->'sourceId') is distinct from 'string' then return false; end if;
   source_id:=source->>'sourceId';
   if source_id='bucharest-b365' and city->>'id'='683506' then expected_feed:='https://b365.ro/feed/';expected_publisher:='B365';expected_terms:='https://b365.ro/despre-noi/';
   elsif source_id='bucharest-buletin' and city->>'id'='683506' then expected_feed:='https://buletin.de/bucuresti/feed/';expected_publisher:='Buletin de București';expected_terms:='https://buletin.de/bucuresti/termeni-si-conditii/';
   elsif source_id='osaka-city-press' and city->>'id'='1853909' then expected_feed:='https://www.city.osaka.lg.jp/hodoshiryo/rss.xml';expected_publisher:='City of Osaka';expected_terms:='https://www.city.osaka.lg.jp/main/site_policy/0000000148.html';
   else return false; end if;
   if source_id=any(source_ids) or source->>'publisher' is distinct from expected_publisher or source->>'feedUrl' is distinct from expected_feed or source->>'termsUrl' is distinct from expected_terms
    or jsonb_typeof(source->'state') is distinct from 'string' or source->>'state' not in ('ready','partial','unavailable')
    or jsonb_typeof(source->'count') is distinct from 'number' or source->>'count' !~ '^[0-9]+$'
    or jsonb_typeof(source->'rejected') is distinct from 'number' or source->>'rejected' !~ '^[0-9]+$' or (source->>'rejected')::numeric>9007199254740991 then return false; end if;
   source_ids:=array_append(source_ids,source_id);
   select count(*) into count_articles from jsonb_array_elements(snapshot->'articles') a where a->>'sourceId'=source_id;
   if (source->>'count')::numeric<>count_articles then return false; end if;
   if source->>'state'='unavailable' then
    if source->'checkedAt'<>'null'::jsonb or count_articles<>0 or jsonb_typeof(source->'error') is distinct from 'string' or source->>'error' !~ '^[A-Z][A-Z0-9_]{1,80}$' then return false; end if;
   else
    if source->'error'<>'null'::jsonb or jsonb_typeof(source->'checkedAt') is distinct from 'string'
     or (source->>'checkedAt')::timestamptz>generated+interval '5 seconds' or (source->>'checkedAt')::timestamptz<=generated-interval '5 minutes'
     or exists(select 1 from jsonb_array_elements(snapshot->'articles') a where a->>'sourceId'=source_id and a->>'checkedAt'<>source->>'checkedAt')
     or (source->>'state'='partial')<>((source->>'rejected')::numeric>0) then return false; end if;
   end if;
  end loop;
 end loop;
 return true;
exception when others then return false;
end $$;
$definition_2$;
 execute $definition_3$
create or replace function public.dlkt_info_find_news_corpus_article(p_id text,p_revision text,p_city_id text default null,p_epoch bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; n timestamptz:=statement_timestamp();
begin
 perform dlkt_info_private.require_public_refresh_writer();
 if p_id is null or p_revision is null or p_revision !~ '^[a-f0-9]{64}$' or (p_epoch is not null and p_epoch not between 1 and 9007199254740991)
  or (p_city_id is null and p_id !~ '^[a-f0-9]{24}$')
  or (p_city_id is not null and not ((p_city_id='683506' and p_id ~ '^local-news:683506:bucharest-(b365|buletin):[a-f0-9]{24}$')
    or (p_city_id='1853909' and p_id ~ '^local-news:1853909:osaka-city-press:[a-f0-9]{24}$'))) then raise exception using errcode='22023',message='NEWS_CORPUS_REFERENCE_INVALID'; end if;
 if p_city_id is null then
  select jsonb_build_object('kind','global','card',a.value) into result
  from dlkt_info_private.news_corpus_epochs e cross join lateral jsonb_array_elements(e.corpus->'cards') a
  where e.revision is not null and e.expires_at>n and (p_epoch is null or e.fence=p_epoch) and a.value->>'id'=p_id and a.value->>'contentHash'=p_revision
   and (a.value->>'observedAt')::timestamptz>n-interval '1 hour' and (a.value->>'observedAt')::timestamptz<=n+interval '5 minutes'
   and (a.value->>'date')::timestamptz>n-interval '24 hours' and (a.value->>'date')::timestamptz<=n
  order by e.revision desc limit 1;
 else
  select jsonb_build_object('kind','local','article',a.value,'city',local.value->'city') into result
  from dlkt_info_private.news_corpus_epochs e cross join lateral jsonb_array_elements(e.corpus->'local') local
  cross join lateral jsonb_array_elements(local.value->'snapshot'->'articles') a
  where e.revision is not null and e.expires_at>n and (p_epoch is null or e.fence=p_epoch) and local.value->'city'->>'id'=p_city_id
   and a.value->>'id'=p_id and a.value->>'documentHash'=p_revision
   and dlkt_info_private.valid_news_local_article(a.value,local.value->'city',n)
  order by e.revision desc limit 1;
 end if;
 return result;
end $$;
$definition_3$;
 after_metadata:='{}';
 foreach signature in array signatures loop
  after_metadata:=array_append(after_metadata,(select pg_catalog.to_jsonb(p) from pg_catalog.pg_proc p where p.oid=pg_catalog.to_regprocedure(signature)));
 end loop;
 for i in 1..array_length(signatures,1) loop
  if (before_metadata[i]-'prosrc') is distinct from (after_metadata[i]-'prosrc')
  then raise exception using errcode='55000',message='REVIEWED_LOCAL_MULTICITY_METADATA_CHANGED',detail=signatures[i]; end if;
  if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(after_metadata[i]->>'prosrc','UTF8')),'hex') is distinct from after_hashes[i]
  then raise exception using errcode='55000',message='REVIEWED_LOCAL_MULTICITY_BODY_MISMATCH',detail=signatures[i]; end if;
 end loop;
 after_readiness:=public.dlkt_info_read_database_readiness();
 if after_readiness is distinct from before_readiness then raise exception using errcode='55000',message='REVIEWED_LOCAL_MULTICITY_READINESS_CHANGED'; end if;
end;
$reviewed_local_multicity$;
