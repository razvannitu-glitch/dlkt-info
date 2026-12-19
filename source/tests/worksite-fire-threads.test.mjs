import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {groupStories} from '../.build/src/iceo/story-grouping.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {newsFeedsFor} from '../.build/src/local/news-policy.js';
import {CorpusMemoryStore,article,epoch} from './fixtures/news-corpus.mjs';

const evidence=JSON.parse(readFileSync(new URL('./fixtures/worksite-fire-originals.json',import.meta.url)));
const [district,city,otherFire]=evidence.global,local=evidence.local.a;
const time=Date.parse(local.checkedAt)+1000;
const key='test-only-immutable-bookmarks-012345678901234567890123456789';
function edition(){
 const sources=newsFeedsFor(evidence.local.city).map(feed=>({sourceId:feed.id,publisher:feed.publisher,feedUrl:feed.endpoint,termsUrl:feed.termsUrl,
  state:'ready',checkedAt:local.checkedAt,count:feed.id===local.sourceId?1:0,rejected:0,error:null}));
 const locals=[{city:evidence.local.city,snapshot:{articles:[local],sources}}];
 return new NewsPageService(new CorpusMemoryStore([epoch([...evidence.global,...Array.from({length:33},(_,i)=>article(720+i,{now:time}))],locals,{now:time})]),key,()=>time+1);
}
async function readAll(service,cityId){
 const request={filter:'all',language:'ro',countryCode:'RO',geographicHome:true,selection:'browse',sourceScope:'all',cityId,period:'recent'};
 const pages=[];let cursor=null;do {const page=await service.read({...request,cursor});assert.equal(validNewsPage(page,time+1,cityId?evidence.local.city:undefined),true);pages.push(page);cursor=page.nextCursor;}while(cursor);
 return pages;
}
const members=group=>new Set([group.card,...group.related].map(original=>original.id));
const variant=(original,id,props)=>({...original,id,identity:'https://example.org/'+id,sourceUrl:'https://example.org/'+id,...props});
test('the checked originals remain one report on the ordinary geographic Home and across its signed pages',async()=>{
 const service=edition();
 for(const [cityId,expected] of [[evidence.local.city.id,3],[null,2]]){
  const pages=await readAll(service,cityId);assert.ok(pages.length>=2);const items=pages.flatMap(p=>p.items);
  const report=items.filter(i=>[local.id,city.id,district.id].includes(i.card.id));
  assert.equal(report.length,1);const item=report[0];assert.equal(item.story.sourceTotal,expected);assert.equal(item.story.basis,'shared-event');
  assert.deepEqual(new Set([item.card,...item.story.related.map(s=>s.card)].map(card=>card.sourceUrl)),
   new Set([city.sourceUrl,district.sourceUrl,...(cityId?[local.url]:[])]));
  if(cityId){assert.equal(item.card.id,local.id);assert.equal(pages[0].items[0].card.id,local.id);}
  assert.ok(items.some(i=>i.card.id===otherFire.id));assert.equal(new Set(items.map(i=>i.key)).size,items.length);
 }
});
test('a worksite fire can be worded from the building or the event across a clock boundary',()=>{
 const first=variant(district,'a',{title:'Un bloc in constructie din Sectorul 5 a luat foc',date:'2026-12-06T14:59:59Z'});
 const second=variant(city,'b',{title:'Un bloc aflat in constructie a luat foc in Bucuresti',date:'2026-12-06T15:00:01Z'});
 const [group]=groupStories([first,second]);assert.deepEqual(members(group),new Set(['a','b']));assert.equal(group.basis,'shared-event');
 assert.equal(groupStories([second,first])[0].key,group.key);
});
test('two different districts or explicit street addresses cannot be bridged by a city-wide report',()=>{
 for(const [a,b] of [
  [{title:district.title},{title:district.title.replace('Sectorul 3','Sectorul 6')}],
  [{summary:'Foc pe strada Lalelelor.'},{summary:'Foc pe strada Plopilor.'}],
  [{summary:'Foc pe strada Lalelelor, nr. 12.'},{summary:'Foc pe strada Lalelelor, nr. 37.'}],
  [{summary:'Foc pe Șoseaua Lalelelor.'},{summary:'Foc pe Șoseaua Plopilor.'}],
 ]){
  const original=variant(district,'a',a),second=variant(district,'b',b);
  for(const rows of [[original,city,second],[city,second,original]]){
   const groups=groupStories(rows);assert.equal(groups.length,3);assert.ok(groups.every(g=>g.related.length===0));
  }
 }
 const first=variant(district,'a',{summary:'Foc pe strada Lalelelor.'}),second=variant(city,'b',{summary:'Foc pe strada Plopilor.'});
 assert.equal(groupStories([first,second]).length,2);
 const contradictory=variant(district,'c',{summary:'Incendiul a izbucnit in Sectorul 5.'});
 assert.equal(groupStories([city,contradictory]).length,2);
});
test('a different building, city, day, noncurrent phase, or two vague reports stays separate',()=>{
 for(const props of [{title:city.title.replace('București','Craiova')},{title:city.title.replace('bloc','imobil')},
  {title:city.title.replace('Incendiu','Exercițiu de incendiu')},{title:city.title.replace('Incendiu','Un nou incendiu')},
  {date:'2026-12-07T15:37:57Z'},{date:'2026-12-06T02:10:00Z'}]){
  assert.equal(groupStories([district,variant(city,'b',props)]).length,2);
 }
 assert.equal(groupStories([city,variant(city,'c',{title:'Un bloc in constructie a luat foc in Bucuresti'})]).length,2);
});
test('the three checked originals remain one card under Accidents and keep their geographic representative',async()=>{
 const service=edition(),query={language:'ro',cityId:evidence.local.city.id,countryCode:'RO',sourceScope:'all',filter:'03000000',cursor:null};
 const page=await service.read(query);assert.equal(validNewsPage(page,time+1,evidence.local.city),true);
 assert.equal(page.filteredTotal,2);assert.equal(page.counts['03000000'],2);
 const fire=page.items.find(item=>item.card.id===local.id);assert.ok(fire);assert.equal(fire.story.sourceTotal,3);
 assert.deepEqual(new Set(fire.story.related.map(source=>source.card.id)),new Set([district.id,city.id]));
 assert.equal(page.items.filter(item=>item.card.id===otherFire.id).length,1);
});

test('distinct named neighborhoods, conflicting municipalities and a denied fire stay separate',()=>{
 const one=variant(district,'a',{summary:'Incendiul a izbucnit in cartierul Titan din Bucuresti.'});
 const two=variant(city,'b',{summary:'Incendiul a izbucnit in cartierul Vitan din Bucuresti.'});
 for(const order of [[one,two,city],[city,two,one]])assert.equal(groupStories(order).length,3);
 for(const summary of ['Incendiul a izbucnit in municipiul Ploiesti.','Foc in cartierul Titan din Ploiesti.',
   'Un astfel de incendiu nu a avut loc.','Incendiul s-a extins din cartierul Titan in cartierul Vitan.']){
  assert.equal(groupStories([one,variant(city,'b',{summary})]).length,2,summary);
 }
 const same=variant(city,'c',{summary:'Foc in cartierul Titan.'});
 assert.deepEqual(members(groupStories([one,same])[0]),new Set(['a','c']));
});

test('a reviewed French event brief follows the verified originals across an edition and expires with its evidence',async()=>{
 const {prepareReviewedEventBriefs,reviewedEventBrief}=await import('../.build/src/iceo/reviewed-event-briefs.js');
 const page=await edition().read({language:'fr',cityId:evidence.local.city.id,countryCode:'RO',sourceScope:'all',filter:'03000000',cursor:null});
 const item=page.items.find(row=>row.card.id===local.id);
 assert.ok(item?.story);
 const now=Date.parse(item.card.checkedAt)+1000;
 assert.equal(reviewedEventBrief(item,'fr',now),null);
 await prepareReviewedEventBriefs(page.items,'fr');
 const brief=reviewedEventBrief(item,'fr',now);
 assert.ok(brief);
 assert.match(brief.title,/secteur 3 de Bucarest/);
 assert.match(brief.summary,/Drumul Gura Caliței/);
 assert.equal(brief.credit,'Synthèse DLKT');
 assert.equal(reviewedEventBrief(item,'ro',now),null);
 assert.equal(reviewedEventBrief(item,'fr',Date.parse(local.validUntil)),null);
 for(const other of page.items.filter(row=>row!==item))assert.equal(reviewedEventBrief(other,'fr',now),null);

 // Primary order and an unrelated change in the RSS document are immaterial.
 const reordered=structuredClone(item);
 reordered.card.news.documentHash='d'.repeat(64);
 const [first,second]=reordered.story.related;
 const globalFirst={...first,key:'article:'+first.card.id,category:item.category,
  story:{...reordered.story,related:[second,{kind:'local',card:reordered.card}]}};
 await prepareReviewedEventBriefs([globalFirst],'fr');
 assert.deepEqual(reviewedEventBrief(globalFirst,'fr',now),brief);

 const changes=[
  row=>{row.card.news.summary+=' Correction.';row.card.text=row.card.news.summary;},
  row=>{row.story.key='story:'+'a'.repeat(64);},
  row=>{row.story.related.pop();row.story.sourceTotal--;},
  row=>{row.story.related[1]={kind:'global',card:otherFire};},
  row=>{row.story.related[0].card.contentHash='1'.repeat(64);},
  row=>{row.story.related[0].card.title+=' Update';},
  row=>{row.story.related[0].card.sourceUrl+='?revision=2';},
  row=>{row.story.nextSourcesCursor='continuation';row.story.sourceTotal++;},
 ];
 for(const change of changes){
  const changed=structuredClone(item);change(changed);
  await prepareReviewedEventBriefs([changed],'fr');
  assert.equal(reviewedEventBrief(changed,'fr',now),null);
 }
});

test('the Romanian event credits only its confirmed headline and retains every original source URL',async()=>{
 const {eventReadingOriginal,confirmedReadingFields}=await import('../.build/src/iceo/news-page-contracts.js');
 for(const cityId of [evidence.local.city.id,null]){
  const pages=await readAll(edition(),cityId),page=pages.find(page=>page.items.some(item=>item.story?.basis==='shared-event'));
  const item=page.items.find(item=>item.story?.basis==='shared-event'),originals=[item,...item.story.related];
  const chosen=eventReadingOriginal(item,'ro','RO');
  assert.ok([district.sourceUrl,city.sourceUrl].includes(chosen.card.sourceUrl));
  assert.equal(chosen.card.summary,undefined);
  assert.deepEqual(item.story.nativeReading,{locale:'ro',sourceId:chosen.card.id,revision:chosen.card.contentHash,field:'title'});
  assert.equal(confirmedReadingFields(item,chosen,'ro'),'title');
  for(const other of originals.filter(source=>source.card.id!==chosen.card.id))assert.equal(confirmedReadingFields(item,other,'ro'),null);
  const expected=[district.sourceUrl,city.sourceUrl,...(cityId?[local.url]:[])];
  assert.equal(item.story.sourceTotal,expected.length);
  assert.deepEqual(new Set(originals.map(source=>source.card.sourceUrl)),new Set(expected));
  if(cityId)assert.equal(item.card.sourceUrl,local.url);
 }
});
