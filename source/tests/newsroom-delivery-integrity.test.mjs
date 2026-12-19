import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage,NEWS_MAX_RESPONSE_BYTES} from '../.build/src/iceo/news-page-contracts.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {newsroomRevisionPayload,parseNewsroomReadings,NEWSROOM_MAX_BYTES} from '../.build/src/iceo/newsroom-readings.js';
import {NewsroomEditionReadings,reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {prepareNewsroomCatalog,withPreparedEditorialReadings,withPreparedTranslations} from '../.build/src/iceo/newsroom-preparation.js';
import {NOW,article,epoch,hash,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
import {original,success,deferred,until,NOW as translationTime} from './fixtures/editorial-translation.mjs';

const key='newsroom-projection-synthetic-key-'.repeat(3);
const title='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
const summary='Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.';
const snapshot=rows=>({version:1,locale:'ro',rows});
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
const pageFor=(cards,now=NOW)=>new NewsPageService(new CorpusMemoryStore([epoch(cards,[],{now})]),key,()=>now)
 .read({language:'ro',sourceScope:'all',cityId:null,countryCode:'RO',filter:'all',cursor:null});
async function rowFor(item,extras=[]){
 const url=item.card.sourceUrl;
 const row={key:item.key,url,evidenceSha256:await reviewedEvidenceDigest([item]),title,summary,evidence:[{url,note:'Controlled source.'},...extras]};
 return {...row,revision:'ro-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)};
}
test('a wire-limited page recovers only omitted approved pairs through the existing catalogue reader',async()=>{
 const cards=Array.from({length:20},(_,i)=>{
  const sourceUrl='https://www.dw.com/en/'+('x'.repeat(2760))+'/a-'+(12501000+i);
  const card={...article(1000+i),sourceUrl,identity:sourceUrl,id:hash(sourceUrl).slice(0,24),boundary:'日'.repeat(3900),attribution:'文'.repeat(3900)};
  card.contentHash=hash(cardContent(card));return card;
 });
 const raw=await pageFor(cards);
 assert.ok(validNewsPage(raw,NOW));assert.equal(raw.items.length,20);
 const extras=Array.from({length:15},(_,i)=>({url:'https://example.org/'+i+'/'+('a'.repeat(2960)),note:'Controlled reference.'}));
 const catalog=snapshot(await Promise.all(raw.items.map(item=>rowFor(item,extras))));
 assert.ok(parseNewsroomReadings(catalog,'ro'));assert.ok(bytes(catalog)<=NEWSROOM_MAX_BYTES,bytes(catalog));
 assert.ok(bytes(raw)+bytes(catalog)>NEWS_MAX_RESPONSE_BYTES,bytes(raw)+bytes(catalog));
 const page=JSON.parse(JSON.stringify(await withPreparedEditorialReadings(raw,catalog,()=>NOW)));
 assert.ok(validNewsPage(page,NOW));assert.ok(bytes(page)<=NEWS_MAX_RESPONSE_BYTES);
 assert.deepEqual(page.items.map(item=>item.card),raw.items.map(item=>item.card));assert.equal(page.nextCursor,raw.nextCursor);
 assert.ok(page.items.some(item=>item.editorialReading));
 assert.ok(page.items.some(item=>!Object.hasOwn(item,'editorialReading')),'wire budget cannot turn approved copy into an authoritative absence');
 let loads=0;
 const reader=new NewsroomEditionReadings(async()=>{loads++;return prepareNewsroomCatalog(catalog);},()=>{});
 for(let i=0;i<200&&reader.sync(page,page.items)==='pending';i++)await delay(2);
 assert.equal(loads,1);
 for(const item of page.items)assert.equal(reader.reading(item,'ro',NOW)?.summary,summary);
 reader.reset();
});
test('prepared copy is isolated from mutable source rows, with ambiguous keys and incomplete authority rejected',async()=>{
 const raw=await pageFor([article(999)]),row=await rowFor(raw.items[0]),catalog=snapshot([row]);
 const prepared=await prepareNewsroomCatalog(catalog),page=await withPreparedEditorialReadings(raw,catalog,()=>NOW);
 assert.equal(prepared.rows.length,1);assert.equal(page.items[0].editorialReading.row.title,title);
 row.title='Changed after acceptance';row.evidence[0].note='Changed after acceptance';
 assert.equal(prepared.rows[0].title,title);assert.equal(page.items[0].editorialReading.row.title,title);
 assert.equal(page.items[0].editorialReading.row.evidence[0].note,'Controlled source.');
 const valid=await rowFor(raw.items[0]),ambiguous=snapshot([valid,structuredClone(valid)]);
 assert.equal((await prepareNewsroomCatalog(ambiguous)).rows.length,0);
 assert.equal((await withPreparedEditorialReadings(raw,ambiguous,()=>NOW)).items[0].editorialReading,null);
 assert.equal((await withPreparedEditorialReadings(raw,snapshot([row]),()=>NOW)).items[0].editorialReading,null);
});
test('a noncanonical cache expiry cannot become an accepted rights deadline by reformatting',async()=>{
 const page=await pageFor([original().card],translationTime);
 const reader={readPrepared:async query=>success(query,{title,summary},{expiresAt:'2026-12-02T12:01:00Z'})};
 const result=await withPreparedTranslations(page,reader,()=>translationTime);
 assert.equal(result.items[0].preparedTranslation,undefined);
});
test('a verified cache pair cannot be rewritten through a field reference retained by its transport',async()=>{
 const page=await pageFor([original().card],translationTime);
 const fields={title,summary};
 const result=await withPreparedTranslations(page,{readPrepared:async query=>success(query,fields)},()=>translationTime);
 assert.ok(result.items[0].preparedTranslation);
 fields.summary='Replaced after preparation';
 assert.equal(result.items[0].preparedTranslation.reading.fields.summary,summary);
});

test('a stalled page rights screening returns the intact edition and retains its bounded slot until it settles',async t=>{
 const page=await pageFor([original().card],translationTime),holds=[];
 t.mock.timers.enable({apis:['setTimeout']});
 const reader={readPrepared(){assert.fail('a stalled plan cannot start a cache read');},async planPreparedReads(_candidates,signal){
  const hold=deferred();holds.push({hold,signal});await hold.promise;
  return {indexes:[],async read(){assert.fail('an empty plan cannot start a cache read');}};
 }};
 const read=()=>withPreparedTranslations(page,reader,()=>translationTime);
 const first=read(),second=read();await until(()=>holds.length===2);
 t.mock.timers.tick(1500);
 assert.equal(await first,page);assert.equal(await second,page);assert.ok(holds.every(value=>value.signal.aborted));
 assert.equal(await read(),page);assert.equal(holds.length,2,'timeouts do not release work still in flight');
 for(const {hold} of holds)hold.resolve();
 await new Promise(resolve=>setImmediate(resolve));
 const resumed=read();await until(()=>holds.length===3);holds[2].hold.resolve();
 assert.equal(await resumed,page);
});
