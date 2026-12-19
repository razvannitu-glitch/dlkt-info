import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ExploreReading} from '../.build/src/explore/canonical-reading.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {newsroomRevisionPayload} from '../.build/src/iceo/newsroom-readings.js';
import {NOW,article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const KEY='test-only-explore-reviewed-receipt-123456789012345678901234567890';
const title='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
const summary='Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.';
async function receipt(item,corrupt=false){
 const sources=[item,...(item.story?.related??[])];
 const row={key:item.story?.key??item.key,url:item.card.sourceUrl,evidenceSha256:await reviewedEvidenceDigest(sources),title,summary,
  evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Controlled editorial test evidence.'}))};
 row.revision='ro-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24);
 if(corrupt)row.title+=' Actualizare.'; // Valid wire shape, invalid bound editorial revision.
 return {locale:'ro',row};
}
test('Explore admits only cryptographically bound attached editorial readings, preserving every original and making no extra request',async()=>{
 const cards=[article(61701),article(61702)];
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW);
 const raw=await service.read(parseNewsPageRequest('/api/news-page?explore=1&lang=ro&category=all&sourceScope=all&selection=browse'));
 const page={...raw,items:[{...raw.items[0],editorialReading:await receipt(raw.items[0])},{...raw.items[1],editorialReading:await receipt(raw.items[1],true)}]};
 assert.ok(validNewsPage(page,NOW),'forged revision still has valid wire shape, requiring browser digest verification');
 const requests=[];
 let resolve,reader;
 const settled=new Promise(done=>{resolve=done;});
 reader=new ExploreReading(()=>{const view=reader.view();if(!view.loading)resolve(view);},async(url,options)=>{
  requests.push(url);assert.equal(options.credentials,'omit');
  assert.equal(new URL(url,'https://reader.invalid').searchParams.get('readingFields'),'4');
  return new Response(JSON.stringify(page),{headers:{'content-type':'application/json'}});
 },()=>NOW);
 reader.select({locale:'ro',city:null,countryCode:null,category:'all'});
 const view=await settled;assert.equal(view.failed,false);assert.equal(view.rows.length,2);
 assert.equal(view.rows[0].reviewed?.brief.title,title);assert.equal(view.rows[0].reviewed?.brief.summary,summary);
 assert.equal(view.rows[1].reviewed,undefined,'corrupt reviewed text cannot reach the Explore renderer');
 assert.deepEqual(view.rows.map(row=>row.item.card),raw.items.map(item=>item.card));
 assert.equal(requests.length,1,'no separate catalogue or translation provider request');
 reader.clear();
});
