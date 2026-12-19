import test from 'node:test';
import assert from 'node:assert/strict';
import {setupExplore} from '../.build/src/explore/browser.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {NOW,article,local,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
import {LOCALES,t as translate} from '../.build/src/i18n/locale.js';
import {createHash} from 'node:crypto';
import {NewsroomEditionReadings,reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {newsroomRevisionPayload} from '../.build/src/iceo/newsroom-readings.js';

// This event/DOM fixture exercises the actual controller and deferred responses.
// It does not claim CSS layout, browser rendering or live provider coverage.
class ElementFixture extends EventTarget {
 constructor(tag='div') {super();this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.dataset={};this.attributes=new Map();this.className='';this.id='';this.value='';this.hidden=false;this.disabled=false;this.ownText='';}
 get textContent(){return this.ownText+this.children.map(child=>child.textContent).join('');}
 set textContent(value){this.ownText=String(value);for(const child of this.children)child.parentElement=null;this.children=[];}
 get isConnected(){return this===document.body||Boolean(this.parentElement?.isConnected);}
 remove(){if(this.parentElement){const siblings=this.parentElement.children;siblings.splice(siblings.indexOf(this),1);this.parentElement=null;}}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}
 prepend(...nodes){for(const node of [...nodes].reverse()){node.remove();node.parentElement=this;this.children.unshift(node);}}
 replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
 setAttribute(name,value){this.attributes.set(name,String(value));}
 getAttribute(name){return this.attributes.get(name)??null;}
 removeAttribute(name){this.attributes.delete(name);}
 matches(selector){if(selector==='[data-world-city]')return typeof this.dataset.worldCity==='string';if(selector.startsWith('.'))return this.className.split(/\s+/u).includes(selector.slice(1));return this.tagName.toLowerCase()===selector;}
 querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 focus(){document.activeElement=this;}
 scrollIntoView(){}
 getBoundingClientRect(){return{top:0,bottom:100,width:300,height:100};}
}
const cities={
 bucharest:{id:'683506',name:'Bucharest',countryCode:'RO',country:'Romania',region:'București',lat:44.43,lon:26.1,timezone:'Europe/Bucharest'},
 tokyo:{id:'1850147',name:'Tokyo',countryCode:'JP',country:'Japan',region:'Tokyo',lat:35.68,lon:139.69,timezone:'Asia/Tokyo'},
 paris:{id:'2988507',name:'Paris',countryCode:'FR',country:'France',region:'Île-de-France',lat:48.85,lon:2.35,timezone:'Europe/Paris'},
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function waitFor(check){
 for(let i=0;i<200;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}
 assert.ok(check(),'rendered result did not settle');
}
const response=data=>new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
const KEY='test-only-explore-browser-cursor-123456789012345678901234567890';

function harness(t,url='https://www.dlkt.info/?explore=1',{records=[],locals=[],deferNews=false,deferCatalogue=false,attachNull=false,preparePage}={}){
 t.mock.method(Date,'now',()=>NOW+1000);
 const service=new NewsPageService(new CorpusMemoryStore([epoch(records,locals)]),KEY,()=>NOW+1000);
 const newsRequests=[],catalogueRequests=[],newsPages=[];
 const originals=new Map(),restore=()=>{for(const[key,descriptor]of originals)descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key];};
 const install=(key,value)=>{originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});};
 const doc=new EventTarget();doc.body=new ElementFixture('body');doc.visibilityState='hidden';doc.activeElement=doc.body;doc.createElement=tag=>new ElementFixture(tag);
 const ids=new Map();
 const names=['world-explore','world-title','world-open','world-nav','world-city-query','world-search','world-city-results','world-search-status','world-country','world-category','world-cards','world-status','world-place-title','world-place-date','world-empty','world-empty-title','world-empty-copy','world-more-wrap','world-more','world-country-view','world-reset-category','world-refresh','world-coverage-copy','world-copy-status','world-copy-fallback','world-everywhere','world-back','world-reset-place','world-copy','entry-today','entry-return','entry-saved','entry-show-city'];
 for(const id of names){const node=new ElementFixture(id.includes('query')||id.includes('fallback')?'input':id==='world-search'?'form':'div');node.id=id;ids.set(id,node);doc.body.append(node);}
 const section=ids.get('world-explore');for(const id of names.filter(id=>id.startsWith('world-')&&!['world-explore','world-open','world-nav'].includes(id)))section.append(ids.get(id));
 const destinations=new Map();for(const city of Object.values(cities)){const button=new ElementFixture('button');button.dataset.worldCity=city.id;section.append(button);destinations.set(city.id,button);}
 doc.getElementById=id=>ids.get(id)??null;
 const win=new EventTarget();win.location=new URL(url);win.scrollBy=()=>{};
 const historyCalls=[],history={pushState:(_state,_title,next)=>{historyCalls.push(['push',next]);win.location=new URL(next,win.location);},replaceState:(_state,_title,next)=>{historyCalls.push(['replace',next]);win.location=new URL(next,win.location);}};
 const requests=[],events=[],writes=[];
 for(const type of ['dlkt:city-selected','dlkt:reader-selected','dlkt:daily-selected'])doc.addEventListener(type,event=>events.push({type,detail:event.detail}));
 const fetch=(target,options)=>{
  const parsed=new URL(target,win.location);assert.equal(parsed.origin,win.location.origin,'only local public lookup endpoints are used');assert.equal(options.credentials,'omit');
  if(parsed.pathname==='/api/news-page'){
   if(parsed.searchParams.get('view')==='readings'){
    assert.equal(parsed.searchParams.get('prepared'),'1');assert.equal(options.method,'GET');
    assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');
    if(deferCatalogue)return new Promise(resolve=>catalogueRequests.push({url:parsed,signal:options.signal,resolve:data=>resolve(response(data))}));
    catalogueRequests.push({url:parsed,signal:options.signal});return Promise.resolve(response({version:1,locale:parsed.searchParams.get('lang'),rows:[]}));
   }
   assert.equal(parsed.searchParams.get('explore'),'1');assert.equal(parsed.searchParams.get('sourceScope'),'all');assert.equal(parsed.searchParams.get('readingFields'),'4');
   assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');
   const request=parseNewsPageRequest(parsed.href);
   const completion=()=>service.read(request).then(async raw=>{const page=preparePage?await preparePage(raw):attachNull?{...raw,items:raw.items.map(item=>({...item,editorialReading:null}))}:raw;newsPages.push(page);return response(page);});
   if(!deferNews){newsRequests.push({url:parsed,signal:options.signal});return completion();}
   return new Promise(resolve=>newsRequests.push({url:parsed,signal:options.signal,resolve:async()=>resolve(await completion()),fail:()=>resolve(new Response('',{status:503}))}));
  }
  assert.equal(parsed.pathname,'/api/places');
  if(parsed.searchParams.get('countries')==='1')return Promise.resolve(response({countries:[{code:'FR',name:'France'},{code:'JP',name:'Japan'},{code:'RO',name:'Romania'}]}));
  return new Promise(resolve=>requests.push({url:parsed,signal:options.signal,resolve:data=>resolve(response(data))}));
 };
 for(const[key,value]of Object.entries({document:doc,window:win,history,HTMLElement:ElementFixture,innerHeight:800,fetch,
  localStorage:{setItem:(...args)=>writes.push(['localStorage',...args]),removeItem:(...args)=>writes.push(['localStorage.remove',...args]),getItem:()=>null},
  sessionStorage:{setItem:(...args)=>writes.push(['sessionStorage',...args]),removeItem:(...args)=>writes.push(['sessionStorage.remove',...args]),getItem:()=>null},
  indexedDB:{open:(...args)=>{writes.push(['indexedDB.open',...args]);throw Error('EXPLORE_MUST_NOT_OPEN_PRIVATE_STORAGE');}}}))install(key,value);
 const renderings=[],renderedCards=[];
 const controller=setupExplore({saved:()=>{},
  card:(item,page,_city,_index,_total,brief)=>{renderedCards.push(item.card);const article=new ElementFixture('article');article.dataset.cardId=item.card.id;article.dataset.transportLocale=page.language;article.dataset.briefRevision=brief?.revision??'';const content=new ElementFixture('div');content.className='card-content';const title=new ElementFixture('h3');title.textContent=brief?.title??item.card.title;content.append(title);if(brief){const summary=new ElementFixture('p');summary.textContent=brief.summary;content.append(summary);}const evidence=new ElementFixture('details');evidence.className='evidence';article.append(content,evidence);return article;},
  reconcile:(target,next)=>{renderings.push(next.querySelectorAll('article').map(article=>({id:article.dataset.cardId,signature:article.dataset.liveSignature,scope:article.dataset.exploreScope,text:article.textContent,transportLocale:article.dataset.transportLocale,briefRevision:article.dataset.briefRevision})));target.replaceChildren(...next.children);}});
 t.after(()=>{ids.get('world-back').dispatchEvent(new Event('click'));restore();});
 const click=id=>(ids.get(id)??destinations.get(id)).dispatchEvent(new Event('click'));
 const pending=(key,value)=>requests.find(request=>request.url.searchParams.get(key)===value);
 return{doc,win,ids,click,pending,requests,newsRequests,catalogueRequests,newsPages,writes,events,historyCalls,controller,renderings,renderedCards,
  resolveCity:async city=>{const request=pending('id',city.id);assert.ok(request,'city lookup was requested');request.resolve({cities:[city],cityAliases:[city.name]});await tick();},
  pop:next=>{win.location=new URL(next,win.location);win.dispatchEvent(new Event('popstate'));}};
}

test('restored profiles do not close an explicitly opened Explore URL; explicit navigation still closes it',async t=>{
 const h=harness(t);await tick();
 for(const type of ['dlkt:reader-selected','dlkt:daily-selected','dlkt:city-selected'])h.doc.dispatchEvent(new CustomEvent(type,{detail:{restored:true,city:cities.tokyo}}));
 h.doc.dispatchEvent(new CustomEvent('dlkt:city-selected',{detail:{estimated:true,city:cities.tokyo}}));
 assert.equal(h.doc.body.dataset.worldExplore,'active');assert.equal(h.ids.get('world-explore').hidden,false);assert.equal(h.win.location.searchParams.get('explore'),'1');
 h.click('entry-today');assert.equal(h.ids.get('world-explore').hidden,true);assert.equal(h.win.location.searchParams.has('explore'),false);
});

test('rapid Tokyo to Paris selection retains category and ignores a late Tokyo response',async t=>{
 const h=harness(t,'https://www.dlkt.info/?explore=1&city=1850147&category=culture');
 const tokyoRequest=h.pending('id',cities.tokyo.id);assert.ok(tokyoRequest);h.click(cities.paris.id);assert.equal(tokyoRequest.signal.aborted,true);
 await h.resolveCity(cities.paris);tokyoRequest.resolve({cities:[cities.tokyo],cityAliases:['Tokyo','東京']});await tick();
 assert.equal(h.ids.get('world-place-title').textContent,'Paris, France');assert.equal(h.ids.get('world-city-query').value,'Paris');
 assert.equal(h.win.location.searchParams.get('city'),cities.paris.id);assert.equal(h.win.location.searchParams.get('country'),'FR');assert.equal(h.win.location.searchParams.get('category'),'culture');
});

test('history navigation invalidates a previous search even when the aborted response arrives late',async t=>{
 const h=harness(t);await tick();h.ids.get('world-city-query').value='Paris';h.ids.get('world-search').dispatchEvent(new Event('submit',{cancelable:true}));
 const old=h.pending('q','Paris');assert.ok(old);
 h.pop('https://www.dlkt.info/?explore=1&country=JP');assert.equal(old.signal.aborted,true);old.resolve({cities:[cities.paris]});await tick();
 assert.equal(h.ids.get('world-city-results').hidden,true);assert.equal(h.ids.get('world-city-results').children.length,0);assert.equal(h.ids.get('world-search-status').textContent,'');
 assert.equal(h.ids.get('world-place-title').textContent,'Japan');assert.equal(h.win.location.searchParams.get('country'),'JP');
});

test('public place/category navigation and history leave private preferences untouched',async t=>{
 const h=harness(t,'https://www.dlkt.info/?explore=1&category=science');await tick();h.click(cities.tokyo.id);await h.resolveCity(cities.tokyo);
 h.ids.get('world-category').value='01000000';h.ids.get('world-category').dispatchEvent(new Event('change'));
 h.click('world-everywhere');h.pop('https://www.dlkt.info/?explore=1&country=FR&category=culture');await tick();h.click('world-back');
 assert.deepEqual(h.writes,[]);assert.deepEqual(h.events,[],'Explore does not publish home/profile selection events');
 assert.equal(h.win.location.searchParams.has('explore'),false);assert.equal(h.ids.get('world-explore').hidden,true);
});

test('city selection reads only strict city scope and never displays the previous world page',async t=>{
 const entry=local(4),records=Array.from({length:3},(_,i)=>article(61000+i));
 const h=harness(t,'https://www.dlkt.info/?explore=1&lang=en',{records,locals:[entry]});await tick();
 assert.deepEqual(h.renderings.at(-1).map(item=>item.id).sort(),[...records,...entry.snapshot.articles].map(item=>item.id).sort());
 h.click(cities.bucharest.id);assert.equal(h.ids.get('world-cards').querySelectorAll('article').length,0);
 await h.resolveCity(cities.bucharest);await tick();
 assert.equal(h.renderings.at(-1).length,4);assert.ok(h.renderings.at(-1).every(item=>item.scope==='city'));
 assert.equal(h.newsRequests.at(-1).url.searchParams.get('city'),cities.bucharest.id);
 assert.equal(h.newsRequests.at(-1).url.searchParams.get('country'),'RO');
 h.click('world-everywhere');await tick();assert.deepEqual(h.renderings.at(-1).map(item=>item.id).sort(),[...records,...entry.snapshot.articles].map(item=>item.id).sort());
});
 
test('Romanian presentation changes country/category labels without changing the selected geography',async t=>{
 const h=harness(t,'https://www.dlkt.info/?explore=1&country=JP&category=culture&lang=ro');await tick();
 assert.equal(h.ids.get('world-place-title').textContent,'Japonia');
 assert.equal(h.ids.get('world-country').value,'JP');assert.equal(h.ids.get('world-category').value,'01000000');
 assert.match(h.ids.get('world-category').textContent,/Cultur[aă]/);
 assert.equal(h.ids.get('world-empty').hidden,false);assert.equal(h.newsRequests.at(-1).url.searchParams.get('category'),'01000000');
 assert.deepEqual(h.writes,[]);assert.deepEqual(h.events,[]);
});

test('changing language cancels an in-flight search and late city results cannot restore old-language UI',async t=>{
 const h=harness(t);await tick();h.ids.get('world-city-query').value='Paris';h.ids.get('world-search').dispatchEvent(new Event('submit',{cancelable:true}));
 const old=h.pending('q','Paris');assert.ok(old);
 h.win.location.searchParams.set('lang','ar');h.doc.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:'ar'}}));
 assert.equal(old.signal.aborted,true);old.resolve({cities:[cities.paris]});await tick();
 assert.equal(h.ids.get('world-city-results').hidden,true);assert.equal(h.ids.get('world-city-results').children.length,0);
 assert.match(h.ids.get('world-place-title').textContent,/[\u0600-\u06ff]/u);assert.deepEqual(h.writes,[]);
});

test('every selected locale keeps foreign originals in the canonical all-source scope',async t=>{
 const records=[article(61101,{language:'en'}),article(61102,{language:'de'}),article(61103,{language:'es'})];
 const expected=records.map(record=>record.id).sort();
 const h=harness(t,'https://www.dlkt.info/?explore=1&lang=en',{records});await tick();
 const first=h.renderings.at(-1);assert.deepEqual(first.map(item=>item.id).sort(),expected);
 const headCount=h.newsRequests.length;
 for(const language of [...LOCALES.map(({code})=>code).filter(code=>code!=='en'),'en']){
  h.win.location.searchParams.set('lang',language);h.doc.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:language}}));await tick();
  const shown=h.renderings.at(-1);
  assert.deepEqual(shown.map(item=>item.id).sort(),expected);
  for(const record of records)assert.ok(shown.find(item=>item.id===record.id).text.includes(record.title));
  assert.equal(h.newsRequests.length,headCount,'language alone must not replace the committed edition');
  assert.equal(h.newsRequests.at(-1).url.searchParams.get('lang'),'en');
  assert.ok(h.ids.get('world-coverage-copy').textContent.startsWith(translate(language,'homeOriginalSources')+' · '));
 }
 h.pop('https://www.dlkt.info/?explore=1&country=FR&lang=ro');await tick();
 assert.equal(h.ids.get('world-cards').querySelectorAll('article').length,0);
 h.pop('https://www.dlkt.info/?explore=1&lang=ro');await tick();
 assert.deepEqual(h.renderings.at(-1).map(item=>item.id).sort(),expected);assert.deepEqual(h.writes,[]);
});

test('shared Explore URLs retain the chosen language and exclude unrelated private query values',async t=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator'),copied=[];
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{languages:['de-DE'],clipboard:{writeText:async value=>{copied.push(value);}}}});
 t.after(()=>original?Object.defineProperty(globalThis,'navigator',original):delete globalThis.navigator);
 const h=harness(t,'https://www.dlkt.info/?explore=1&country=JP&category=culture&lang=ro&private=excluded#private-anchor');await tick();
 h.click('world-copy');await tick();assert.equal(copied.length,1);const url=new URL(copied[0]);
 assert.equal(url.searchParams.get('lang'),'ro');assert.equal(url.searchParams.get('country'),'JP');assert.equal(url.searchParams.get('category'),'culture');
 assert.equal(url.searchParams.has('private'),false);assert.equal(url.hash,'');assert.deepEqual(h.writes,[]);
});

test('Explore traverses signed canonical pages, preserves cards on failure, and retries the same cursor',async t=>{
 const records=Array.from({length:44},(_,i)=>article(61200+i));
 const h=harness(t,'https://www.dlkt.info/?explore=1&lang=ro',{records,deferNews:true});await tick();
 await h.newsRequests[0].resolve();await tick();
 assert.equal(h.renderings.at(-1).length,20);assert.equal(h.ids.get('world-more-wrap').hidden,false);
 h.click('world-more');const next=h.newsRequests.at(-1);const cursor=next.url.searchParams.get('cursor');assert.ok(cursor);
 next.fail();await tick();assert.equal(h.renderings.at(-1).length,20);assert.equal(h.ids.get('world-more-wrap').hidden,false);
 h.click('world-more');assert.equal(h.newsRequests.at(-1).url.searchParams.get('cursor'),cursor);
 await h.newsRequests.at(-1).resolve();await tick();assert.equal(h.renderings.at(-1).length,40);
 h.click('world-more');await h.newsRequests.at(-1).resolve();await tick();assert.equal(h.renderings.at(-1).length,44);
 assert.equal(h.ids.get('world-more-wrap').hidden,true);assert.deepEqual(h.renderings.at(-1).map(item=>item.id).sort(),records.map(item=>item.id).sort());
 assert.deepEqual(h.writes,[]);assert.deepEqual(h.events,[]);
});

test('filter and initial locale changes abort uncommitted canonical pages even when stale responses arrive late',async t=>{
 const records=[article(61301,{category:'01000000'}),article(61302,{category:'13000000'})];
 const h=harness(t,'https://www.dlkt.info/?explore=1&lang=en',{records,deferNews:true});await tick();
 const world=h.newsRequests[0];h.ids.get('world-category').value='01000000';h.ids.get('world-category').dispatchEvent(new Event('change'));
 const filter=h.newsRequests.at(-1);assert.equal(world.signal.aborted,true);
 h.win.location.searchParams.set('lang','ro');h.doc.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:'ro'}}));
 const romanian=h.newsRequests.at(-1);assert.equal(filter.signal.aborted,true);
 assert.equal(romanian.url.searchParams.get('category'),'01000000');assert.equal(romanian.url.searchParams.get('lang'),'ro');
 await romanian.resolve();await tick();const selected=h.renderings.at(-1);assert.equal(selected.length,1);assert.equal(selected[0].id,records[0].id);
 await world.resolve();await filter.resolve();await tick();assert.deepEqual(h.renderings.at(-1),selected);
 h.click('world-refresh');const refresh=h.newsRequests.at(-1);assert.equal(refresh.url.searchParams.has('cursor'),false);
 h.click('world-back');assert.equal(refresh.signal.aborted,true);await refresh.resolve();await tick();assert.equal(h.ids.get('world-cards').querySelectorAll('article').length,0);
});


async function reviewedRow(item,locale,title,summary,stale=false){
 const sources=[item,...(item.story?.related??[])];
 const row={key:item.story?.key??item.key,url:item.card.sourceUrl,
  evidenceSha256:stale?'a'.repeat(64):await reviewedEvidenceDigest(sources),title,summary,
  evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Controlled editorial test evidence.'}))};
 row.revision=locale+'-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24);
 return row;
}
test('committed Explore survives locale changes during continuation, applies only the selected prepared catalogue and preserves exact cursor',async t=>{
 const records=Array.from({length:44},(_,i)=>article(62100+i));
 const h=harness(t,'https://www.dlkt.info/?explore=1&lang=en',{records,deferNews:true,deferCatalogue:true,attachNull:true});await tick();
 await h.newsRequests[0].resolve();await tick();
 const first=h.renderings.at(-1),firstIds=first.map(item=>item.id);assert.equal(first.length,20);
 assert.equal(h.catalogueRequests.length,0,'explicit null is not a same-language catalogue fallback');
 h.click('world-more');const next=h.newsRequests.at(-1),cursor=next.url.searchParams.get('cursor');assert.ok(cursor);
 h.win.location.searchParams.set('lang','ro');h.doc.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:'ro'}}));
 assert.equal(next.signal.aborted,false);assert.equal(h.newsRequests.length,2);
 const romanian=h.catalogueRequests.at(-1);assert.equal(romanian.url.searchParams.get('lang'),'ro');
 const matching=await reviewedRow(h.newsPages[0].items[0],'ro','Titlu editorial in limba romana.','Rezumat editorial distinct al evenimentului verificat.');
 const stale=await reviewedRow(h.newsPages[0].items[1],'ro','Titlu neactualizat.','Rezumat neactualizat al unei relatari diferite.',true);
 romanian.resolve({version:1,locale:'ro',rows:[matching,stale]});
 await waitFor(()=>h.renderings.at(-1)?.[0]?.briefRevision===matching.revision);
 assert.deepEqual(h.renderings.at(-1).map(item=>item.id),firstIds);
 assert.equal(h.renderings.at(-1)[1].briefRevision,'','wrong evidence cannot supply translated text');
 assert.ok(h.renderings.at(-1)[0].text.includes(matching.summary));
 await next.resolve();await tick();
 assert.equal(h.renderings.at(-1).length,40);assert.deepEqual(h.renderings.at(-1).slice(0,20).map(item=>item.id),firstIds);
 assert.equal(h.renderings.at(-1)[0].briefRevision,matching.revision);
 assert.equal(h.catalogueRequests.length,1,'continuation must reuse the prepared catalogue for its edition');
 h.win.location.searchParams.set('lang','ar');h.doc.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:'ar'}}));
 const arabic=h.catalogueRequests.at(-1);assert.equal(arabic.url.searchParams.get('lang'),'ar');assert.equal(h.renderings.at(-1)[0].briefRevision,'');
 h.pop('https://www.dlkt.info/?explore=1&lang=en');assert.equal(arabic.signal.aborted,true);
 arabic.resolve({version:1,locale:'ar',rows:[]});await tick();assert.equal(h.renderings.at(-1).length,40);
 assert.ok(h.renderings.at(-1).every(item=>item.transportLocale==='en'&&item.briefRevision===''));
 h.click('world-more');const third=h.newsRequests.at(-1);
 assert.equal(third.url.searchParams.get('lang'),'en');assert.notEqual(third.url.searchParams.get('cursor'),cursor);
 await third.resolve();await tick();assert.equal(h.renderings.at(-1).length,44);
 assert.deepEqual(h.renderings.at(-1).map(item=>item.id).sort(),records.map(item=>item.id).sort());
 h.win.location.searchParams.set('lang','ja');h.doc.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:'ja'}}));
 h.click('world-refresh');const refresh=h.newsRequests.at(-1);
 assert.equal(refresh.url.searchParams.get('lang'),'ja');assert.equal(refresh.url.searchParams.has('cursor'),false,'explicit refresh alone may take a new head in the selected locale');
});

test('legacy omission uses the exact approved catalogue in Explore without replacing originals',async t=>{
 const h=harness(t,'https://www.dlkt.info/?explore=1&lang=ro',{records:[article(62200)],deferCatalogue:true});
 await waitFor(()=>h.catalogueRequests.length===1);
 const item=h.newsPages[0].items[0],row=await reviewedRow(item,'ro','Un titlu editorial aprobat.','Un rezumat verificat distinct.');
 h.catalogueRequests[0].resolve({version:1,locale:'ro',rows:[row]});
 await waitFor(()=>h.renderings.at(-1)?.[0]?.briefRevision===row.revision);
 assert.equal(h.newsRequests.length,1);assert.equal(h.renderings.at(-1)[0].id,item.card.id);
 assert.equal(h.renderedCards.at(-1).sourceUrl,item.card.sourceUrl);
});

test('Explore verifies attached receipts once and uses the catalogue only for omissions until the locale changes',async t=>{
 const sync=t.mock.method(NewsroomEditionReadings.prototype,'sync');
 const h=harness(t,'https://www.dlkt.info/?explore=1&lang=ro',{
  records:[article(62301),article(62302),article(62303)],deferCatalogue:true,
  async preparePage(page){
   const [first,second,third]=page.items;
   const row=await reviewedRow(first,'ro','Un titlu editorial aprobat.','Un rezumat verificat distinct.');
   return {...page,items:[{...first,editorialReading:{locale:'ro',row}},{...second,editorialReading:null},third]};
  }
 });
 await waitFor(()=>h.catalogueRequests.length===1);
 const [first,second,third]=h.newsPages[0].items;
 const requested=()=>sync.mock.calls.at(-1).arguments[1].map(item=>item.key);
 assert.deepEqual(requested(),[third.key]);
 const recovered=await reviewedRow(third,'ro','Un alt titlu aprobat.','O explicatie suplimentara pentru ultima stire.');
 const absent=await reviewedRow(second,'ro','Titlu in afara editiei.','Textul exclus explicit nu poate fi recuperat.');
 h.catalogueRequests[0].resolve({version:1,locale:'ro',rows:[absent,recovered]});
 await waitFor(()=>h.renderings.at(-1)?.[2]?.briefRevision===recovered.revision);
 assert.deepEqual(h.renderings.at(-1).map(row=>row.briefRevision),[first.editorialReading.row.revision,'',recovered.revision]);
 assert.deepEqual(requested(),[third.key]);
 h.win.location.searchParams.set('lang','fr');
 h.doc.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:'fr'}}));
 await waitFor(()=>h.catalogueRequests.length===2);
 assert.deepEqual(requested(),[first.key,second.key,third.key]);
 assert.equal(h.catalogueRequests.at(-1).url.searchParams.get('lang'),'fr');
 assert.equal(h.newsRequests.length,1);
});
