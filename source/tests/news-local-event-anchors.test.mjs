import test from 'node:test';
import assert from 'node:assert/strict';
import {findCity} from '../.build/src/local/cities.js';
import {newsFeedsFor} from '../.build/src/local/news-policy.js';
import {parseLocalNews} from '../.build/src/local/news-service.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {validNewsPage as publicPage} from '../public/news-page-contracts.js';
import {pageItemEventTier} from '../public/news-event-geography.js';
import {article,CorpusMemoryStore,epoch,iso} from './fixtures/news-corpus.mjs';

// Real local headline forms seen in the Dec 18 city editions (epochs 16884,
// 16892). Controlled RSS dates and links test geography, not a live feed grant.
const tax='Sute de clădiri neîngrijite din Sectorul 1 vor fi supraimpozitate cu până la 500% în 2027. Lista completă';
const office='Biroul Cetățeanului din Sectorul 1 ajunge în zona Romană, pe 18 și 21 decembrie';
const grid='Rusia a încercat să saboteze infrastructură energetică din București și Ilfov, acuză Ministerul Apărării';
const shop='Războiul de o Zi al Titanilor din București. Reacția Carrefour la deschiderea Lidl Obor, cel mai mare din București și la doi pași de hipermarketul din Veranda Mall al fraților Pavăl';
const now=Date.parse('2026-12-18T08:25:00.000Z'),clock=()=>now+1000,city=findCity('683506');
const base={language:'ro',sourceScope:'all',cityId:city.id,countryCode:'RO',filter:'all',cursor:null,period:'recent'};
const home={...base,geographicHome:true,pageLease:true,positionLease:true};
function service(rows){
 const articles=[],sources=[];
 for(const feed of newsFeedsFor(city)){
  const entries=rows.filter(({publisher})=>publisher===feed.id);
  const items=entries.map(({title},i)=>'<item><title>'+title+'</title><link>'+feed.home+'probe-anchor-'+(100000+i)+'/</link><pubDate>'+
    new Date(now-60_000-i*1000).toUTCString()+'</pubDate>'+(feed.creditAuthor?'<dc:creator>Test Reporter</dc:creator>':'')+'</item>');
  const xml='<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>'+feed.title+'</title><link>'+feed.home+'</link>'+items.join('')+'</channel></rss>';
  if(entries.length)articles.push(...parseLocalNews(xml,feed.id,city,iso(now),now,{full:true}).articles);
  sources.push({sourceId:feed.id,publisher:feed.publisher,feedUrl:feed.endpoint,termsUrl:feed.termsUrl,state:'ready',checkedAt:iso(now),count:entries.length,rejected:0,error:null});
 }
 assert.equal(articles.length,rows.length);
 const stored=epoch([article(18477,{now})],[{city,snapshot:{articles,sources}}],{now});
 return new NewsPageService(new CorpusMemoryStore([stored]),'test-only-checked-city-headlines-20261218-1234567890',clock);
}
const local=title=>({title,publisher:title===shop?'bucharest-b365':'bucharest-buletin'});
for(const [title,needsProof] of [[tax,false],[office,false],[grid,true],[shop,true]]){
 test('an anchored local development precedes a foreign item and survives city and country Explore: '+title.slice(0,23),async()=>{
  const reader=service([local(title)]);
  for(const query of [home,{...base,explore:true},{...base,language:'ja',explore:true,cityId:null}]){
   const page=await reader.read(query),place=query.cityId?city:undefined,scope=place?'local':'national';
   assert.equal(validNewsPage(page,clock(),place),true);assert.equal(publicPage(page,clock(),place),true);
   assert.equal(page.coverage[scope],1);assert.equal(page.total,query.explore?1:2);
   const item=page.items[0];assert.equal(item.card.title,title);assert.equal(pageItemEventTier(item,place??null,'RO'),scope);
   if(query.positionLease)assert.deepEqual(page.resolution.entries.map(e=>e.scope),['local','international']);
   if(title===shop)assert.equal(item.category,'04000000');
   if(needsProof){
    assert.ok(item.catalogCity?.places.some(p=>p.candidates.some(c=>c[0]===city.id)));
    const detached={...item};delete detached.catalogCity;
    assert.equal(pageItemEventTier(detached,place??null,'RO'),'international');
    assert.equal(publicPage({...page,items:[detached,...page.items.slice(1)]},clock(),place),false);
   }else{
    const detached=structuredClone(item);detached.card.news.geoAnchors=['Sectorul 6'];
    assert.ok([null,'international'].includes(pageItemEventTier(detached,place??null,'RO')));
    assert.equal(publicPage({...page,items:[detached,...page.items.slice(1)]},clock(),place),false);
   }
  }
 });
}
test('a publisher, actor, comparison or competing destination cannot supply the event site',async()=>{
 const rows=[
  'Proprietarii din Sectorul 1 vor fi supraimpozitați pentru imobilele din Viena',
  tax.replace('vor fi','nu vor fi'),office.replace('zona Romană','zona centrală din Cluj'),
  'Incendiu în Londra. Reacția turiștilor din București',
  grid.replace('a încercat','nu a încercat'),grid.replace('și Ilfov','și Londra'),
  shop.replace('cel mai mare din București','cel mai mare din Sofia'),
  shop.replace('la deschiderea','la posibila deschidere'),office+'?',
 ].map(title=>({title,publisher:'bucharest-b365'}));
 const reader=service(rows);
 const page=await reader.read(home);
 assert.equal(page.coverage.local,0);assert.equal(page.coverage.national,0);
 assert.equal((await reader.read({...base,explore:true})).total,0);
});
for(const title of [
 'Școlile din Sectorul 4 suspendă cursurile marți',
 'În Sectorul 3 începe modernizarea parcului',
 'Podul din București se redeschide pentru pietoni',
 'Bucharest council suspends parking fees on Friday',
 'Repairs begin at the hospital in Bucharest',
 'La mairie de Bucharest suspend le stationnement payant',
 'El ayuntamiento de Bucharest anuncia nuevas obras',
 'Die Stadtverwaltung in Bucharest sperrt eine Brücke',
 'A prefeitura de Bucharest suspende as obras na ponte',
 'Il municipio di Bucharest sospende i lavori sulla strada',
]){
 test('reviewed service territory uses the original clause across reader languages: '+title,async()=>{
  const reader=service([local(title)]);
  for(const language of ['ro','ja']){
   const page=await reader.read({...home,language});
   assert.ok(publicPage(page,clock(),city));
   assert.equal(page.items[0].card.title,title);
   assert.equal(page.coverage.local,1);
   assert.equal(pageItemEventTier(page.items[0],city,'RO'),'local');
  }
 });
}
test('local service words cannot rescue an unsupported geographic assertion',async()=>{
 const rows=[
  'Turiștii din București anunță deschiderea unui magazin la Viena',
  'Metrorex anunță lucrări în Londra pentru turiștii din București',
  'Turiștii din București anunță un program nou',
  'Metrorex nu suspendă circulația în București',
  'Infirmat: lucrări în București',
  'Biroul din Sectorul 1 ar putea ajunge în alt oraș',
  'Lucrări în Sectorul 1 și Sectorul 2',
  'Metrorex anunță lucrări comparativ cu București',
  'Bucharest council might suspend fees',
  'Museum in Bucharest is not opening this month',
  'Tourists from Bucharest announce a new clinic',
  'School in Bucharest and London suspends classes',
  'Clinic near Bucharest reopens',
  'Le service de Bucharest pourrait suspendre les inscriptions',
  'El ayuntamiento de Bucharest no anuncia obras',
  'Die Stadtverwaltung in Bucharest sperrt die Brücke nicht',
  'Il municipio di Bucharest non sospende i lavori',
  'O companie din București deschide un magazin în străinătate',
  'Delegația din București deschide un birou peste hotare',
  'A TV program about Bucharest',
  'Metrorex anunță că ar urma să înceapă lucrări în București',
  'Anunț retras: lucrări în București',
  'Local team in Bucharest announces opening of Moscow office',
  'London hospital opens inspection office for Bucharest customers',
  'Metrorex deschide o stație în zona Cluj',
  'Institutul din București deschide un birou în zona Paris',
  'Bucharest clinic announces opening of Paris office',
  'Primăria Sectorului 1 suspendă lucrările în orașul Cluj',
  'Metrorex anunță lucrări în localitatea Voluntari',
 ].map(local);
 const reader=service(rows);
 const page=await reader.read(home);
 assert.equal(page.coverage.local,0);
 assert.equal(page.coverage.national,0);
 assert.equal((await reader.read({...base,explore:true})).total,0);
});
