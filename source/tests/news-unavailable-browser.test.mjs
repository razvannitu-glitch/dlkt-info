import test from 'node:test';
import assert from 'node:assert/strict';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {appendNewsPlanReferences,newsHistoricalSourceNode,newsUnavailableSourceNode} from '../.build/src/iceo/news-unavailable-browser.js';
import {newsStorySourcesNode} from '../.build/src/iceo/news-story-browser.js';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {validNewsPlanReferencesPage,validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {article,epoch,hash,CorpusMemoryStore,NOW,iso} from './fixtures/news-corpus.mjs';

/** Actual page2 service responses, real signed reference cursors, and an independently reobserved source epoch. */
async function fixture(count=27){
 let time=NOW;
 const cards=Array.from({length:count},(_,index)=>{
  const card={...article(index+7000,{published:NOW-100000,observed:NOW-3597000}),
   title:'Scientists announce new findings in quantum computing after laboratory tests'};
  return {...card,contentHash:hash(cardContent(card))};
 });
 const store=new CorpusMemoryStore([epoch(cards)]);
 const service=new NewsPageService(store,'offline-historical-ui-fixture-'.repeat(3),()=>time);
 const query=parseNewsPageRequest('/api/news-page?lang=en&sourceScope=all&category=all&country=RO&lease=page2');
 const page=await service.read(query);
 assert.equal(validNewsPage(page,NOW),true);assert.equal(page.items.length,1);
 const item=page.items[0],entry=page.resolution.entries[0];assert.equal(item.story.sourceTotal,count);
 const originals=[item,...item.story.related];let next=item.story.nextSourcesCursor;
 while(next){const response=await service.readSources(next);originals.push(...response.sources);next=response.nextCursor;}
 assert.equal(originals.length,count);
 time=NOW+1000;
 const reobserved=cards.map(card=>({...card,observedAt:iso(time)})),current=epoch(reobserved,[],{now:time,id:'2',revision:2});
 store.epochs.set(current.epoch,current);store.latest=current.epoch;
 const newerPage=await service.read(query);assert.equal(validNewsPage(newerPage,time),true);
 assert.equal(newerPage.items[0].key,item.key);
 time=NOW+4000;const references=[],pages=new Map();next=entry.sourceReferencesCursor;
 while(next){
  const response=await service.readReferences(next);
  assert.equal(validNewsPlanReferencesPage(response,time),true);pages.set(response.offset,response);
  references.push(...response.references);next=response.nextCursor;
 }
 assert.equal(references.length,count);
 return {page,item,entry,originals,references,newerPage,response(offset=0){
  const response=pages.get(offset);assert.ok(response,'the requested historical page came from the actual service');return structuredClone(response);
 }};
}

// The EventTarget DOM fixture follows news-story-browser.test.mjs; networking is always explicitly supplied.
class TextFixture{constructor(text){this.textContent=text;this.parentElement=null;}remove(){if(this.parentElement){const list=this.parentElement.children;list.splice(list.indexOf(this),1);this.parentElement=null;}}}
class ElementFixture extends EventTarget{
 constructor(tag,document){super();this.tagName=tag.toUpperCase();this.ownerDocument=document;this.parentElement=null;this.children=[];this.attributes={};this.dataset={};this.className='';this.open=false;this.hidden=false;this.disabled=false;this.focusCount=0;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/u).filter(Boolean),...names])].join(' ');}};}
 get isConnected(){return this===this.ownerDocument.body||Boolean(this.parentElement?.isConnected);}
 get textContent(){return this.children.map(child=>child.textContent).join('');}
 set textContent(value){for(const child of this.children)child.parentElement=null;this.children=[];if(value)this.append(new TextFixture(String(value)));}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}
 remove(){if(this.parentElement){const list=this.parentElement.children;list.splice(list.indexOf(this),1);this.parentElement=null;}}
 setAttribute(name,value){this.attributes[name]=String(value);}removeAttribute(name){delete this.attributes[name];}getAttribute(name){return this.attributes[name]??null;}
 matches(selector){const attribute=selector.match(/\[([^=\]]+)(?:="([^"]*)")?\]$/u);if(attribute){const [full,key,wanted]=attribute;selector=selector.slice(0,-full.length);const value=key.startsWith('data-')?this.dataset[key.slice(5).replace(/-([a-z])/gu,(_m,letter)=>letter.toUpperCase())]:this.attributes[key]??this[key];if(value===undefined||wanted!==undefined&&value!==wanted)return false;}
  if(!selector)return true;if(selector.startsWith('.'))return this.className.split(/\s+/u).includes(selector.slice(1));const [tag,cls]=selector.split('.');return this.tagName.toLowerCase()===tag&&(!cls||this.className.split(/\s+/u).includes(cls));}
 querySelectorAll(selector){const result=[];for(const child of this.children){if(!(child instanceof ElementFixture))continue;if(child.matches(selector))result.push(child);result.push(...child.querySelectorAll(selector));}return result;}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}focus(){this.ownerDocument.activeElement=this;this.focusCount++;}
}
function dom(t,fetcher,now=NOW){const oldDocument=Object.getOwnPropertyDescriptor(globalThis,'document'),oldFetch=globalThis.fetch,oldNow=Date.now;let time=now;const document={activeElement:null,createElement(tag){return new ElementFixture(tag,this);},createTextNode(text){return new TextFixture(text);}};document.body=document.createElement('body');Object.defineProperty(globalThis,'document',{configurable:true,value:document});globalThis.fetch=fetcher;Date.now=()=>time;t.after(()=>{if(oldDocument)Object.defineProperty(globalThis,'document',oldDocument);else delete globalThis.document;globalThis.fetch=oldFetch;Date.now=oldNow;});return {document,time(value){time=value;}};}
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
async function settle(node){for(let i=0;i<30;i++){await new Promise(resolve=>setImmediate(resolve));if(node.getAttribute('aria-busy')!=='true')return;}throw Error('DOM work did not settle');}

const f=await fixture();

test('historical plan references append all27 actual group originals with exact order, revision and expiry',()=>{let references=[];for(const offset of [0,20])references=appendNewsPlanReferences(f.page,f.entry,references,f.response(offset),NOW+4000);assert.deepEqual(references,f.references);assert.ok(Object.isFrozen(references));assert.equal(appendNewsPlanReferences(f.page,f.entry,references,f.response(20),NOW+4000),null);});

test('reference append rejects changed plan, locale, revision, source and offset without changing prefix',()=>{const first=appendNewsPlanReferences(f.page,f.entry,[],f.response(),NOW+4000),before=JSON.stringify(first),second=f.response(20);for(const field of ['epoch','revision','startedAt','language','storyKey','sourceTotal','offset']){const bad={...second,[field]:field==='revision'?2:field==='sourceTotal'?28:field==='offset'?21:field==='startedAt'?iso(NOW+1):field==='language'?'ro':field==='storyKey'?'story:'+'b'.repeat(64):'2'};assert.equal(appendNewsPlanReferences(f.page,f.entry,first,bad,NOW+4000),null,field);}for(const field of ['id','revision']){const bad=structuredClone(second);bad.references[0][field]=field==='id'?'b'.repeat(24):'b'.repeat(64);assert.equal(appendNewsPlanReferences(f.page,f.entry,first,bad,NOW+4000),null,field);}assert.equal(JSON.stringify(first),before);});

test('delivered group keeps historical source disclosure after current source evidence expires',async t=>{const requests=[],{document}=dom(t,async(path,options)=>{requests.push({path,method:options.method});const query=new URL(path,'https://controlled.invalid').searchParams;assert.deepEqual([...query.keys()],['references']);return json(f.response(query.get('references')===f.entry.sourceReferencesCursor?0:20));},NOW+4000);const node=newsStorySourcesNode(f.item,f.page,'ro',undefined,undefined,{entry:f.entry,edition:f.page});assert.ok(node);document.body.append(node);assert.equal(node.dataset.planPosition,'0');assert.equal(requests.length,0);node.open=true;node.dispatchEvent(new Event('toggle'));await settle(node);assert.equal(node.querySelector('ol').children.length,20);node.querySelector('button').dispatchEvent(new Event('click'));await settle(node);assert.equal(node.querySelector('ol').children.length,27);assert.equal(node.querySelector('button').hidden,true);assert.equal(requests.length,2);assert.ok(requests.every(request=>request.method==='GET'));assert.deepEqual(node.querySelector('ol').children.map(row=>row.dataset.sourceId),f.entry.sources.map(source=>source.id));assert.ok(node.querySelector('ol').children.every(row=>row.dataset.referenceMode==='historical-plan'));assert.ok(!node.textContent.includes(f.item.card.title));});

test('active current-source drawer exposes historical references after a real410 without replacing its source prefix',async t=>{const requests=[],{document}=dom(t,async(path)=>{requests.push(path);return new Response('',{status:410});});const node=newsStorySourcesNode(f.item,f.page,'en',undefined,undefined,{entry:f.entry,edition:f.page});assert.ok(node);document.body.append(node);node.open=true;const prefix=node.querySelector('ol').children.map(row=>row.textContent);node.querySelector('button').dispatchEvent(new Event('click'));await settle(node);assert.equal(requests.length,1);assert.ok(new URL(requests[0],'https://controlled.invalid').searchParams.has('sources'));assert.deepEqual(node.querySelector('ol').children.map(row=>row.textContent),prefix);const fallback=node.querySelector('[data-historical-fallback]');assert.ok(fallback);assert.equal(fallback.dataset.planPosition,'0');assert.equal(fallback.querySelector('ol').children.length,0);});

test('wrong retained receipt object or different source group cannot become the fallback',t=>{const {document}=dom(t,async()=>{throw Error('No request expected');},NOW+4000);assert.equal(newsStorySourcesNode(f.item,f.page,'en',undefined,undefined,{entry:f.entry,edition:{...f.page}}),null);assert.equal(newsStorySourcesNode(f.item,f.page,'en',undefined,undefined,{entry:{...f.entry,storyKey:'story:'+'b'.repeat(64)},edition:f.page}),null);assert.equal(document.body.children.length,0);});

test('unavailable group discloses cause separately and never emits a current headline',async t=>{const {document}=dom(t,async()=>json(f.response()),NOW+4000);const entry={...f.entry,outcome:'unavailable',cause:{...f.references[0],reason:'evidence-expired'}};delete entry.itemKey;const node=newsUnavailableSourceNode(document,f.page,entry,'en');document.body.append(node);assert.equal(node.dataset.unavailableReason,'evidence-expired');assert.equal(node.querySelector('ul').children.length,1);node.open=true;node.dispatchEvent(new Event('toggle'));await settle(node);assert.equal(node.querySelector('ol').children.length,20);assert.equal(node.querySelector('ul').hidden,true);assert.ok(!node.textContent.includes(f.item.card.title));});

test('expired durable plan never dispatches another source request',async t=>{let requests=0;const {document}=dom(t,async()=>{requests++;return json(f.response());},Date.parse(f.page.editionExpiresAt));const node=newsHistoricalSourceNode(document,f.page,f.entry,'en');document.body.append(node);node.open=true;node.dispatchEvent(new Event('toggle'));await settle(node);assert.equal(requests,0);assert.equal(node.querySelector('button').disabled,true);assert.equal(node.querySelector('ol').children.length,0);});

test('immutable item receipts survive locale switches and remain bound to the exact retained item',async()=>{let requests=0;const reading=new NewsContinuation(async()=>{requests++;return json(f.page);},()=>NOW);const context={language:'en',sourceScope:'all',filter:'all',cityId:null,countryCode:'RO',pageLease:true,positionLease:true};await reading.start(context);assert.equal(reading.view().error,null);assert.equal(reading.view().items.length,1);const retained=reading.view().items[0],receipt=reading.planReferenceFor(retained);assert.ok(receipt);assert.equal(receipt.edition,reading.editionFor(retained.key));assert.equal(receipt.entry.itemKey,retained.key);assert.equal(reading.planReferenceFor({...retained}),null);await reading.start({...context,language:'ro'});await reading.start(context);assert.equal(requests,1);assert.equal(reading.view().items[0],retained);assert.equal(reading.planReferenceFor(retained),receipt);});

test('a wire-valid URL substitution cannot change a known delivered original',()=>{const changed=structuredClone(f.response());changed.references[0].url='https://www.dw.com/en/unrelated-source/a-90909090';const observation={knownOriginalUrl:f.item.card.sourceUrl,returnedUrl:changed.references[0].url,sameId:changed.references[0].id===f.item.card.id,sameRevision:changed.references[0].revision===f.item.card.contentHash,wireValid:validNewsPlanReferencesPage(changed,NOW+4000),appendAccepted:appendNewsPlanReferences(f.page,f.entry,[],changed,NOW+4000,undefined,f.item)!==null};assert.equal(observation.wireValid,true,'wire shape alone cannot verify the already-known original URL');assert.equal(observation.sameId,true);assert.equal(observation.sameRevision,true);assert.equal(observation.appendAccepted,false);});

test('explicit renewed plan keeps retained item receipt separate from equal-key current-source receipt',async()=>{
 let time=NOW;const requests=[],newer=f.newerPage;
 assert.equal(validNewsPage(newer,NOW+1000),true);
 const reading=new NewsContinuation(async path=>{requests.push(path);return json(requests.length===1?f.page:newer);},()=>time);
 const context={language:'en',sourceScope:'all',filter:'all',cityId:null,countryCode:'RO',pageLease:true,positionLease:true};
 await reading.start(context);const retained=reading.view().items[0],oldReceipt=reading.planReferenceFor(retained);assert.ok(oldReceipt);
 time=NOW+1000;await reading.start(context,true);
 assert.equal(reading.view().error,null);assert.equal(reading.view().items[0],retained);assert.equal(reading.planReferenceFor(retained),oldReceipt);
 const current=reading.currentSourcesFor(retained.key);assert.ok(current);assert.notEqual(current.item,retained);
 const currentReceipt=reading.planReferenceFor(current.item);assert.ok(currentReceipt);
 assert.equal(currentReceipt.entry.sourceReferencesCursor,newer.resolution.entries[0].sourceReferencesCursor);
 assert.notEqual(currentReceipt.entry.sourceReferencesCursor,oldReceipt.entry.sourceReferencesCursor);
 assert.equal(currentReceipt.edition.epoch,'2');assert.equal(oldReceipt.edition.epoch,'1');assert.equal(requests.length,2);
 assert.equal(new URL(requests[1],'https://controlled.invalid').searchParams.get('renew'),'1');
});

test('known original immutable metadata stays bound while older historical checks remain valid',()=>{const currentItem=f.newerPage.items[0];const currentPage={...f.page,items:[currentItem],expiresAt:f.page.editionExpiresAt,resolution:{...f.page.resolution,checkedAt:iso(NOW+1000)}};assert.equal(validNewsPage(currentPage,NOW+4000),true);const oldReferences=f.response();const accepted=appendNewsPlanReferences(currentPage,f.entry,[],oldReferences,NOW+4000,undefined,currentItem);assert.ok(accepted);assert.equal(accepted[0].observedAt,f.references[0].observedAt);assert.equal(accepted[0].expiresAt,f.references[0].expiresAt);assert.notEqual(accepted[0].observedAt,currentItem.card.observedAt);for(const [field,value] of [['url','https://www.dw.com/en/unrelated-source/a-90909090'],['publisher','Different Publisher'],['publishedAt',iso(NOW-50000)],['revision','b'.repeat(64)]]){const changed=structuredClone(oldReferences);changed.references[0][field]=value;assert.equal(appendNewsPlanReferences(currentPage,f.entry,[],changed,NOW+4000,undefined,currentItem),null,field);}});

test('altered known source URL is rejected before any row appears in delivered fallback DOM',async t=>{const changed=structuredClone(f.response());changed.references[0].url='https://www.dw.com/en/unrelated-source/a-90909090';const {document}=dom(t,async()=>json(changed),NOW+4000);const node=newsStorySourcesNode(f.item,f.page,'en',undefined,undefined,{entry:f.entry,edition:f.page});assert.ok(node);document.body.append(node);node.open=true;node.dispatchEvent(new Event('toggle'));await settle(node);assert.equal(node.querySelector('ol').children.length,0);assert.ok(node.querySelector('.news-story-sources-status').textContent);});
