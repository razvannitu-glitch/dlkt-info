import test from 'node:test';
import assert from 'node:assert/strict';
import {newsSourceEventTier} from '../.build/src/iceo/news-event-geography.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {findCity} from '../.build/src/local/cities.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {article,epoch,CorpusMemoryStore,NOW,hash} from './fixtures/news-corpus.mjs';

const bucharest=findCity('683506');
// Exact original captured on www.dlkt.info, epoch 14015 / revision 13427,
// on 14 December 2026. Its actual national weather report was in the
// international package. This receipt is classification evidence, not a
// current-source or complete-reading fixture.
const captured={kind:'global',card:{
 id:'98c535d8c6f24ab1504cc19e',date:'2026-12-13T15:35:01.000Z',kind:'publication',
 title:'După episoade de ger și ninsori, vremea se încălzește în România. Temperaturile ajung la 16 grade',
 topic:'other',version:null,
 boundary:'Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.',
 deadline:null,
 identity:'https://stirileprotv.ro/stiri/vremea/dupa-episoade-de-ger-si-ninsori-vremea-se-incalzeste-in-romania-temperaturile-ajung-la-16-grade.html',
 dateLabel:'Published',publisher:'Știrile ProTV',sourceIds:['news-unclassified'],
 sourceUrl:'https://stirileprotv.ro/stiri/vremea/dupa-episoade-de-ger-si-ninsori-vremea-se-incalzeste-in-romania-temperaturile-ajung-la-16-grade.html',
 observedAt:'2026-12-14T08:12:41.770Z',
 attribution:'Source: Știrile ProTV. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.',
 contentHash:'402595518297e02f1900c2805db67a226f8640ce3ad1c65293f0b7da5d40132b',sourceState:'verified',
 articleSubject:{basis:'publisher-jsonld',keywords:[],sections:['Vremea'],
  articleUrl:'https://stirileprotv.ro/stiri/vremea/dupa-episoade-de-ger-si-ninsori-vremea-se-incalzeste-in-romania-temperaturile-ajung-la-16-grade.html'},
}};
const original=(title,extra={})=>({kind:'global',card:{...article(8100),title,...extra}});
const tier=(title,city=bucharest,country='RO',extra)=>newsSourceEventTier(original(title,extra),city,country);

test('the captured Romanian warming forecast belongs to its named country without publisher or summary inference',()=>{
 const before=JSON.stringify(captured);
 assert.equal(newsSourceEventTier(captured,bucharest,'RO'),'national');
 assert.equal(newsSourceEventTier(captured,null,'RO'),'national');
 assert.equal(newsSourceEventTier(captured,null,'HU'),'international');
 assert.equal(newsSourceEventTier(captured,bucharest,'HU'),'international');
 assert.equal(tier(captured.card.title,bucharest,'RO',{publisher:'Foreign publisher',articleSubject:undefined}),'national');
 assert.equal(JSON.stringify(captured),before,'classification must not rewrite the original');
});

test('literal warming and cooling reports require an exact affected city or country',()=>{
 for(const [title,city,country,expected] of [
  ['Vremea se încălzește în România',bucharest,'RO','national'],
  ['Vremea se răcește în România. Temperaturile scad la 5 grade',bucharest,'RO','national'],
  ['Dupa episoade de ger si ninsori, vremea se incalzeste in Romania',bucharest,'RO','national'],
  ['După ger, vremea se va încălzi în România',bucharest,'RO','national'],
  ['Vremea se va răci în București',bucharest,'RO','local'],
  ['Temperaturile cresc în România',null,'RO','national'],
  ['Temperaturile scad în București',bucharest,'RO','local'],
  ['Weather warms in Kenya',null,'KE','national'],
  ['Weather cools across Canada',null,'CA','national'],
  ['Temperatures rise in New Zealand',null,'NZ','national'],
  ['Temperatures will fall in Japan',findCity('1850147'),'JP','national'],
  ['After frost and snowfall, temperatures rise in Canada',null,'CA','national'],
  ['Weather will cool in Tokyo',findCity('1850147'),'JP','local'],
 ])assert.equal(tier(title,city,country),expected,title);
});

test('comparisons, attribution, reactions, actor origins and metaphors do not establish the affected place',()=>{
 for(const title of [
  'Weather warms in Canada compared with Romania',
  'Weather warms compared with Romania',
  'Vremea se încălzește în Ungaria, spre deosebire de România',
  'Weather warms in Kenya — Romania Daily',
  'Reporters from Romania describe warmer weather in Canada',
  'Visitors from Romania watch temperatures rise in Canada',
  'Turiști din România urmăresc vremea din Canada',
  'Minister in Bucharest reacts to warming weather in Romania',
  'Ministrul comentează: vremea se încălzește în România',
  'Researchers discuss “weather warms in Romania”',
  'Vremea politică se încălzește în România',
  'Relațiile se încălzesc în România',
  'The political temperature rises in Romania',
  'Investors warm to Romania',
 ])assert.equal(tier(title,bucharest,'RO',{publisher:'Romania Daily'}),'international',title);
});

test('warming and cooling preserve foreign qualifiers, uncertainty and conflicting-location guards',()=>{
 for(const title of [
  'Vremea se încălzește în Ungaria',
  'Weather warms near Bucharest',
  'Weather warms in Romania Airlines',
  'Weather warms in Bucharest Square',
  'Weather warms in Romania?',
  'Weather might warm in Romania',
  'Weather warms in Romania in a simulation',
  'Weather warms in Romania. Weather cools in Tokyo',
  'Vremea se încălzește în România. Ninsori în Japonia',
  'Weather warms in Romania. Floods hit Japan',
  'After a political storm, weather warms in Romania',
  'Readers in Tokyo: Weather warms in Romania',
 ])assert.equal(tier(title),'international',title);
 assert.equal(tier('Weather warms in Paris, Texas',findCity('2988507'),'FR'),'international');
 assert.equal(tier('Weather warms in Georgia',null,'GE'),'international');
});

test('weather geography, original identities and complete page order remain the same for every reading locale',async()=>{
 const titles=['Vremea se răcește în București',captured.card.title,'Weather warms in Canada'];
 const cards=titles.map((title,index)=>{
  const card={...article(8110+index,{published:NOW-1000*(index+1)}),title};
  card.contentHash=hash(cardContent(card));return card;
 });
 const stored=epoch(cards),before=JSON.stringify(stored);
 const service=new NewsPageService(new CorpusMemoryStore([stored]),'test-only-temperature-geography-cursor-key-12345678901234567890',()=>NOW+1000);
 let order;
 for(const {code:language} of LOCALES){
  const page=await service.read({language,sourceScope:'all',geographicHome:true,filter:'all',cityId:bucharest.id,cityConfirmed:true,countryCode:'RO',cursor:null,period:'recent'});
  assert.equal(page.language,language);
  assert.deepEqual(page.coverage,{local:1,national:1,international:1},language);
  assert.equal(page.total,cards.length);assert.equal(page.nextCursor,null);
  assert.ok(validNewsPage(page,NOW+1000,bucharest),language);
  assert.deepEqual(page.items.map(item=>newsSourceEventTier(item,bucharest,'RO')),['local','national','international'],language);
  const identities=page.items.map(item=>[item.key,item.card.sourceUrl,item.card.contentHash]);
  if(order)assert.deepEqual(identities,order,language);else order=identities;
  assert.deepEqual(new Set(page.items.map(item=>item.card.sourceUrl)),new Set(cards.map(card=>card.sourceUrl)));
 }
 assert.equal(JSON.stringify(stored),before,'reader language must not change corpus originals');
});
