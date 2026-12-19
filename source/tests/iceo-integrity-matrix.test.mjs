import assert from 'node:assert/strict';
import test from 'node:test';
import {LOCALES} from '../.build/src/i18n/catalog.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {geographicPackageSlots,validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {NOW,article,local,epoch,hash,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const KEY='controlled-iceo-integrity-matrix-123456789012345678901234567890';
const readAt=NOW+1000;
function report(id,title,publisher='DW',url=`https://www.dw.com/en/controlled-iceo-${id}/a-${12500000+id}`){
 const value={...article(id),title,publisher,sourceUrl:url,identity:url,id:hash(url).slice(0,24),attribution:`Source: ${publisher}. Open the original publication.`};
 value.contentHash=hash(cardContent(value));return value;
}
function identity(ref){return `${ref.kind}:${ref.id}:${ref.revision}`;}

test('ICEO geographic receipt keeps exact originals, order and diversity through every page in all 30 reading languages',async()=>{
 const entry=local(3),city=entry.city;
 const neighborhood=report(94001,'Incendiu în Sectorul 6, București');
 const urban=report(94002,'Bucharest City Council approves new road repairs');
 const national=report(94003,'Romania adopts new hospital rules','The Guardian','https://www.theguardian.com/world/2026/nov/22/controlled-iceo-national');
 const foreign=report(94004,'Fire in March');
 const eventTitle='Researchers disclose CVE-2026-43111 in a browser security report';
 const sameEvent=[
  report(94005,eventTitle+' 1','DW'),
  report(94006,eventTitle+' 2','BBC','https://www.bbc.com/news/articles/controlled-iceo-event'),
  report(94007,eventTitle+' 3','Reuters','https://www.reuters.com/technology/controlled-iceo-event/'),
 ];
 const records=[neighborhood,urban,national,foreign,...sameEvent,...Array.from({length:24},(_,i)=>article(94100+i,{category:i%2===0?'04000000':'13000000'}))];
 const reader=new NewsPageService(new CorpusMemoryStore([epoch(records,[entry])]),KEY,()=>readAt);
 const context={cityId:city.id,cityConfirmed:true,neighborhood:'Sector 6',countryCode:'RO',filter:'all',sourceScope:'all',period:'recent',geographicHome:true,pageLease:true,positionLease:true};
 const expected=new Set([...records.map(card=>identity({kind:'global',id:card.id,revision:card.contentHash})),...entry.snapshot.articles.map(card=>identity({kind:'local',id:card.id,revision:card.documentHash}))]);
 let baseline=null;
 assert.equal(LOCALES.length,30);
 for(const {code:language} of LOCALES){
  let cursor=null;const pages=[],cursors=new Set(),entries=[];
  do{
   const page=await reader.read({...context,language,cursor});
   assert.ok(validNewsPage(page,readAt,city),language);
   assert.equal(page.language,language);assert.equal(page.cityId,city.id);assert.equal(page.countryCode,'RO');assert.equal(page.neighborhood,'Sector 6');
   assert.equal(page.resolution.from,entries.length);assert.equal(page.resolution.to,entries.length+page.resolution.entries.length);
   entries.push(...page.resolution.entries);pages.push(page);cursor=page.nextCursor;
   if(cursor!==null){assert.ok(!cursors.has(cursor),'cursor cycle '+language);cursors.add(cursor);}
   assert.ok(pages.length<=4,'bounded fixture '+language);
  }while(cursor!==null);
  assert.ok(pages.length>=2,'exercise page boundaries');
  assert.equal(entries.length,pages[0].total);assert.equal(new Set(entries.map(record=>record.storyKey)).size,entries.length);
  assert.ok(entries.every(record=>record.outcome==='delivered'));
  const all=entries.flatMap(record=>record.sources.map(identity));assert.equal(all.length,expected.size);assert.deepEqual(new Set(all),expected,language);
  const packages=pages[0].geographicPackages,slots=[...geographicPackageSlots(packages)];
  assert.equal(slots.length,entries.length);assert.ok(pages.every(page=>JSON.stringify(page.geographicPackages)===JSON.stringify(packages)));
  const scopeFor=card=>entries.find(record=>record.sources.some(ref=>ref.id===card.id))?.scope;
  assert.equal(scopeFor(neighborhood),'neighborhood');assert.equal(scopeFor(urban),'local');assert.equal(scopeFor(national),'national');assert.equal(scopeFor(foreign),'international');
  const grouped=entries.find(record=>record.sources.some(ref=>ref.id===sameEvent[0].id));
  assert.deepEqual(new Set(grouped.sources.map(ref=>ref.id)),new Set(sameEvent.map(card=>card.id)));
  const seen=new Set();let round=-1;
  for(const [index,record] of entries.entries()){
   const slot=slots[index];assert.equal(record.scope,slot.scope);assert.equal(record.editionPosition,index);
   if(slot.round!==round){round=slot.round;seen.clear();}
   const reserves=['category:'+record.primaryCategory,...record.citationKeys];
   for(const key of new Set(reserves)){assert.ok(!seen.has(key),`${language}: repeated ${key} in round ${round}`);seen.add(key);}
  }
  const projection=entries.map(record=>({story:record.storyKey,scope:record.scope,category:record.primaryCategory,citations:record.citationKeys,originals:record.sources.map(identity).sort()}));
  if(baseline===null)baseline=projection;else assert.deepEqual(projection,baseline,`language must not change editorial identity, scope, or order: ${language}`);
 }
});
