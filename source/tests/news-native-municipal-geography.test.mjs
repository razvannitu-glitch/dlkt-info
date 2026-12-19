import assert from 'node:assert/strict';
import test from 'node:test';
import {findCity,eventCityProof} from '../.build/src/local/cities.js';
import {newsFeed} from '../.build/src/local/news-policy.js';
import {parseLocalNews} from '../.build/src/local/news-service.js';
import {newsCard} from '../.build/src/local/service.js';
import {resolveSourceGeography,pageItemEventTier} from '../.build/src/iceo/news-event-geography.js';

const city=findCity('1853909'),tokyo=findCity('1850147'),foreign=findCity('683506'),feed=newsFeed('osaka-city-press');
const now=Date.parse('2026-12-19T08:15:00Z');
// Every admitted original from the municipal RSS reviewed at 2026-12-19
// 08:24 UTC (18 admitted, 6 rejected by the existing source policy).
// Original feed SHA256 00b794e8d896b850ac404de57b249d12294282b1531240e73c7c46050ad57525.
// Preserve title, URL and publication date, including same-title notices with
// different URLs; these are source observations, not distinct-event counts.
const friday='Fri, 18 Dec 2026 14:00:00 +0900',thursday='Thu, 17 Dec 2026 14:00:00 +0900';
const samples=[
 ['大阪市立住まいのミュージアム「大阪くらしの今昔館」が1月6日から再オープンします','toshiseibi/0000691623.html',friday],
 ['大阪市職員労働組合計画調整局支部と令和9年度の要員配置にかかる職員の勤務労働条件について交渉を行います','toshikotsu/0000693466.html',friday],
 ['大阪市中央区役所における電話不通の一時的な復旧について','chuo/0000695002.html','Fri, 18 Dec 2026 11:00:00 +0900'],
 ['大阪市中央区役所における電話不通について（第1報）','chuo/0000694938.html','Thu, 17 Dec 2026 17:00:00 +0900'],
 ['「令和9年大阪市消防出初式」の詳細が決定しました','shobo/0000694431.html',thursday],
 ['大阪市職員労働組合民生支部から令和9年度適正な業務執行体制に関わる勤務労働条件の確保等について申入れを受けます','fukushi/0000694130.html',friday],
 ['大阪市職員労働組合民生支部から令和9年度適正な業務執行体制に関わる勤務労働条件の確保等について申入れを受けます','kodomo/0000693870.html',friday],
 ['大阪市職員労働組合計画調整局支部と令和9年度の要員配置にかかる職員の勤務労働条件について交渉を行います','osakatokei/0000693425.html',friday],
 ['大阪市職員労働組合市民支部と令和9年度業務執行体制にかかる勤務労働条件について交渉を行います','seisakukikakushitsu/0000693686.html',friday],
 ['大阪市個人情報保護審議会の答申について','somu/0000692894.html',friday],
 ['大阪市職員労働組合計画調整局支部と令和9年度の要員配置にかかる職員の勤務労働条件について交渉を行います','toshikeikaku/0000692717.html',friday],
 ['大阪市職員労働組合市民支部と令和9年度要員配置にかかる職員の勤務労働条件について交渉を行います','fukushutosuishin/0000693711.html',thursday],
 ['大阪市職員労働組合建設局支部と令和9年度の業務執行体制にかかわる勤務労働条件の確保及び労働安全衛生・職場環境改善に関する申入れについて交渉を行います','kensetsu/0000693134.html',thursday],
 ['大阪市教職員組合協議会と教育職員の人事給与制度について交渉を行います','kyoiku/0000694105.html',thursday],
 ['第16回大阪市公文書管理委員会を開催します','somu/0000693177.html',thursday],
 ['大阪市職員労働組合住之江区役所支部と令和9年度要員確保に関する申入れにかかる職員の勤務労働条件等について交渉を行います','suminoe/0000694032.html',thursday],
 ['第15回大阪市空家等対策協議会を開催します','toshikeikaku/0000691899.html',thursday],
 ['第94回大阪市住宅審議会を開催します','toshiseibi/0000692339.html',thursday],
];
function item(title,path=samples[0][1],date=friday){
 const body='<rss version="2.0"><channel><title>'+feed.title+'</title><link>'+feed.home+'</link><item><title><![CDATA['+title+']]></title><link>https://www.city.osaka.lg.jp/hodoshiryo/'+path+'</link><pubDate>'+date+'</pubDate></item></channel></rss>';
 const parsed=parseLocalNews(body,feed.id,city,new Date(now).toISOString(),now,{full:true});assert.equal(parsed.articles.length,1);
 return {kind:'local',card:newsCard(parsed.articles[0],city)};
}
const tier=(source,selected=city,country='JP')=>resolveSourceGeography(source,selected,country,undefined,eventCityProof);
test('all 18 admitted original Japanese municipality notices use their catalog-verified civic jurisdiction',()=>{
 assert.equal(samples.length,18);assert.equal(new Set(samples.map(([,path])=>path)).size,18);
 for(const [title,path,date] of samples){
  const source=item(title,path,date),located=tier(source);
  assert.equal(located.tier,'local',title);assert.ok(located.witness?.places.some(proof=>proof.candidates.some(candidate=>candidate[0]===city.id)),title);
  assert.equal(pageItemEventTier(source,city,'JP'),'international',title);
  assert.equal(pageItemEventTier({...source,catalogCity:located.witness},city,'JP'),'local',title);
  assert.equal(tier(source,tokyo,'JP').tier,'national',title);
  assert.equal(tier(source,null,'JP').tier,'national',title);
  assert.equal(tier(source,foreign,'RO').tier,'international',title);
 }
});

test('municipal source and city string alone cannot place a denied, mixed or foreign event',()=>{
 const [title]=samples[0];
 for(const negative of [
  title.replace('再オープンします','再オープンしません'),
  title.replace('1月6日から','東京で'),
  title.replace('住まいのミュージアム','東京のミュージアム'),
  title+'。京都で火災が発生',
  title+'か',
  '大阪市の観光客が東京へ旅行します',
  samples[1][0].replace('交渉を行います','交渉を行いません'),
  samples[4][0].replace('決定しました','決定していません'),
  samples[5][0].replace('申入れを受けます','申入れを受けません'),
  samples[5][0].replace('民生支部','東京支部'),
  samples[5][0].replace('申入れを受けます','東京で申入れを受けます'),
  samples[13][0].replace('交渉を行います','交渉を行う可能性があります'),
  samples[9][0].replace('の答申について','の答申について、海外で講演します'),
  samples[9][0].replace('個人情報保護','東京個人情報保護'),
  samples[14][0].replace('を開催します','は開催しません'),
  samples[14][0].replace('を開催します','を東京で開催します'),
  samples[14][0]+'。京都で会議を開催します',
  '大阪市職員労働組合のコメント：東京で開催された会議について',
 ]) assert.equal(tier(item(negative)).tier,'international',negative);
});
