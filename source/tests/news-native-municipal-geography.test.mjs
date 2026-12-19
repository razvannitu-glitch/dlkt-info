import assert from 'node:assert/strict';
import test from 'node:test';
import {findCity,eventCityProof} from '../.build/src/local/cities.js';
import {newsFeed} from '../.build/src/local/news-policy.js';
import {parseLocalNews} from '../.build/src/local/news-service.js';
import {newsCard} from '../.build/src/local/service.js';
import {resolveSourceGeography,pageItemEventTier} from '../.build/src/iceo/news-event-geography.js';

const city=findCity('1853909'),tokyo=findCity('1850147'),foreign=findCity('683506'),feed=newsFeed('osaka-city-press');
const now=Date.parse('2026-12-19T08:15:00Z');
// Original municipal press index/linked notices reviewed on 2026-12-19.
const samples=[
 ['大阪市立住まいのミュージアム「大阪くらしの今昔館」が1月6日から再オープンします','toshiseibi/0000691623.html'],
 ['大阪市職員労働組合計画調整局支部と令和9年度の要員配置にかかる職員の勤務労働条件について交渉を行います','toshikotsu/0000693466.html'],
 ['大阪市中央区役所における電話不通の一時的な復旧について','chuo/0000695002.html'],
 ['大阪市中央区役所における電話不通について（第1報）','chuo/0000694938.html'],
 ['「令和9年大阪市消防出初式」の詳細が決定しました','shobo/0000694431.html'],
];
function item(title,path=samples[0][1]){
 const body='<rss version="2.0"><channel><title>'+feed.title+'</title><link>'+feed.home+'</link><item><title><![CDATA['+title+']]></title><link>https://www.city.osaka.lg.jp/hodoshiryo/'+path+'</link><pubDate>Fri, 18 Dec 2026 14:00:00 +0900</pubDate></item></channel></rss>';
 const parsed=parseLocalNews(body,feed.id,city,new Date(now).toISOString(),now,{full:true});assert.equal(parsed.articles.length,1);
 return {kind:'local',card:newsCard(parsed.articles[0],city)};
}
const tier=(source,selected=city,country='JP')=>resolveSourceGeography(source,selected,country,undefined,eventCityProof);
test('Japanese municipal originals bind an institution or service action to its catalog-verified city',()=>{
 for(const [title,path] of samples){
  const source=item(title,path),located=tier(source);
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
 ]) assert.equal(tier(item(negative)).tier,'international',negative);
});
