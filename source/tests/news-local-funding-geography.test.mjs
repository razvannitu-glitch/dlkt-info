import test from 'node:test';
import assert from 'node:assert/strict';
import {findCity,eventCityProof} from '../.build/src/local/cities.js';
import {newsFeed,newsFeedsFor} from '../.build/src/local/news-policy.js';
import {parseLocalNews} from '../.build/src/local/news-service.js';
import {newsCard} from '../.build/src/local/service.js';
import {resolveSourceGeography,pageItemEventTier} from '../.build/src/iceo/news-event-geography.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {article,CorpusMemoryStore,epoch,iso} from './fixtures/news-corpus.mjs';

// Original published by Buletin on 2026-12-18T12:53:17Z, checked in its RSS
// on 2026-12-19. Source document SHA256 from the acquisition evidence:
// 64ee2fcacbdcc77b366874e9a50eed7ae1fe3bbaf7612817b343d419e6d89201.
const headline='Aproape 70.000 de euro pentru Festivalul Liceenilor de la Hala Laminor. Banii ajung la o firmă abonată la bugetul Sectorului 3, care a făcut propagandă pentru POT';
const excerpt='Primăria condusă de Robert Negoiță organizează un nou eveniment dedicat tinerilor din Sectorul 3. Festivalul Liceenilor are loc în această seară, 18 decembrie, la Hala Laminor. Programul include concursuri de Miss și Mister, competiții de talente, jocuri interactive și concerte susținute de Puya și Alex Velea.';
const originalUrl='https://buletin.de/bucuresti/aproape-70-000-de-euro-pentru-festivalul-liceenilor-de-la-hala-laminor-banii-ajung-la-o-firma-abonata-la-bugetul-sectorului-3-care-a-facut-propaganda-pentru-pot/';
const now=Date.parse('2026-12-19T07:40:00Z'),clock=()=>now+1000,city=findCity('683506'),feed=newsFeed('bucharest-buletin');
const sourceScope=(title,summary,selected=city,country='RO',area)=>{
 const original=parse(title,summary),source={kind:'local',card:newsCard(original,city)};
 return resolveSourceGeography(source,selected,country,area,eventCityProof);
};
function parse(title,summary,url=originalUrl){
 const xml='<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>'+feed.title+'</title><link>'+feed.home+'</link><item><title><![CDATA['+title+']]></title><link>'+url+'</link><pubDate>Fri, 18 Dec 2026 12:53:17 GMT</pubDate><dc:creator>Andreea Tudor</dc:creator>'+(summary?'<description><![CDATA['+summary+']]></description>':'')+'</item></channel></rss>';
 const result=parseLocalNews(xml,feed.id,city,iso(now),now,{full:true});assert.equal(result.articles.length,1);
 return result.articles[0];
}
test('a publisher-confirmed municipal expenditure and the same located event are city and country evidence',async()=>{
 const original=parse(headline,excerpt);assert.deepEqual(original.geoAnchors,['Sectorului 3','Sectorul 3']);assert.equal(original.summary,excerpt);
 assert.equal(sourceScope(headline,excerpt).tier,'local');
 assert.equal(sourceScope(headline,excerpt,city,'RO','Sector 3').tier,'neighborhood');
 assert.equal(sourceScope(headline,excerpt,city,'RO','Sector 4').tier,'local');
 assert.equal(sourceScope(headline,excerpt,null,'RO').tier,'national');
 assert.equal(sourceScope(headline,excerpt,findCity('3094802'),'PL').tier,'international');
 const sources=newsFeedsFor(city).map(s=>({sourceId:s.id,publisher:s.publisher,feedUrl:s.endpoint,termsUrl:s.termsUrl,
  ...(s.id===feed.id?{state:'ready',checkedAt:iso(now),count:1,rejected:0,error:null}:{state:'unavailable',checkedAt:null,count:0,rejected:0,error:'NEWS_RIGHTS_EXPIRED'})}));
 const stored=epoch([article(18479,{now})],[{city,snapshot:{articles:[original],sources}}],{now});
 const reader=new NewsPageService(new CorpusMemoryStore([stored]),'test-only-municipal-expenditure-geography-20261219-1234567890',clock);
 for(const language of ['ro','ja','fr']){
  const query={language,sourceScope:'all',cityId:city.id,countryCode:'RO',filter:'all',cursor:null,period:'recent',geographicHome:true,pageLease:true,positionLease:true};
  const page=await reader.read(query);assert.ok(validNewsPage(page,clock(),city),language);
  assert.equal(page.coverage.local,1,language);assert.equal(page.items[0].card.title,headline,language);
  assert.equal(pageItemEventTier(page.items[0],city,'RO'),'local');
  const {geographicHome,pageLease,positionLease,...browse}=query;
  const explore=await reader.read({...browse,explore:true,cityId:null});
  assert.equal(explore.coverage.national,1,language);assert.equal(explore.items[0].card.title,headline,language);
 }
});

test('the same proof grammar supports another expenditure and a catalog-verified city alias',()=>{
 const title='Circa 25.000 de lei pentru Concertul de Primăvară de la Sala Luminisului. Fondurile sunt alocate din bugetul Sectorului 5';
 const summary='Primăria organizează un concert dedicat elevilor din Sectorul 5. Concertul de Primăvară se desfășoară astăzi la Sala Luminisului. Programul include cântece.';
 assert.equal(sourceScope(title,summary,city,'RO','Sector 5').tier,'neighborhood');
 const aliasTitle=headline.replace('Sectorului 3','din Bucharest'),aliasSummary=excerpt.replace('Sectorul 3','Bucharest');
 const resolved=sourceScope(aliasTitle,aliasSummary);
 assert.equal(resolved.tier,'local');assert.ok(resolved.witness?.places.some(proof=>proof.candidates.some(candidate=>candidate[0]===city.id)));
 const detached={kind:'local',card:newsCard(parse(aliasTitle,aliasSummary),city)};
 assert.equal(pageItemEventTier(detached,city,'RO'),'international');
 assert.equal(pageItemEventTier({...detached,catalogCity:resolved.witness},city,'RO'),'local');
});

test('municipal funding does not name a venue by publisher identity, a denial, a foreign site or a second event',()=>{
 for(const [title,summary] of [
  [headline,undefined],
  [headline,excerpt.replace('organizează','nu organizează')],
  [headline.replace('Hala Laminor','Hala Laminor din Viena'),excerpt.replace('Hala Laminor','Hala Laminor din Viena')],
  [headline.replace('Hala Laminor','Hala București din Sofia'),excerpt.replace('Hala Laminor','Hala București din Sofia')],
  [headline,excerpt.replace('Hala Laminor','Sala Unirii')],
  [headline,excerpt.replace('Festivalul Liceenilor are loc','Festivalul Sportivilor are loc')],
  [headline,excerpt.replace('Sectorul 3','Sectorul 4')],
  [headline,excerpt+' Un incendiu în Londra.'],
  [headline+' Un festival are loc la Paris.',excerpt],
 ]) assert.equal(sourceScope(title,summary).tier,'international',title+' / '+String(summary));
});
