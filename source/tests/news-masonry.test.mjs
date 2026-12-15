import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {parseDocument,DomUtils} from 'htmlparser2';
import {NewsMasonry,newsMasonryPositions} from '../.build/src/iceo/news-masonry.js';
import {knowledgeCatalogForReading} from '../.build/src/iceo/knowledge.js';
import {KNOWLEDGE_CARDS} from '../.build/src/iceo/knowledge-catalog.js';
import {newsReadingUpdatesNode,reviewedBriefForCurrentSources} from '../.build/src/iceo/news-story-browser.js';
import {selectInlineKnowledge,orderGeneralKnowledge,GeneralKnowledgeReadingOrder,KnowledgeReadingOrder,appendEligibleKnowledge,isInlineKnowledgeCurrent} from '../.build/src/iceo/knowledge-stream.js';
import {newsPublishedInDay} from '../.build/src/iceo/news-day.js';
import {newsOriginalLanguage,newsSourceEvidenceEpoch} from '../.build/src/iceo/news-page-contracts.js';
import {t as translateMessage} from '../.build/src/i18n/locale.js';
import {newsFilterControls} from './news-filter-controls-fixture.mjs';

test('two hundred variable-height articles retain DOM order and exact gaps beyond grid track limits',()=>{
 const heights=Array.from({length:200},(_,index)=>260.25+(index%7)*67.5),positions=newsMasonryPositions(heights,2);
 assert.equal(positions.length,heights.length);
 const bottom=[0,0];let priorTop=-1,max=0;
 positions.forEach((position,index)=>{
  assert.ok(position.top>=priorTop,'visual starts follow the DOM sequence');priorTop=position.top;
  assert.equal(position.top,bottom[position.column-1]);assert.equal(position.height,heights[index]);
  bottom[position.column-1]=position.top+position.height+16;max=Math.max(max,position.top+position.height);
 });
 assert.ok(max>40000,'long feeds do not depend on implicit grid track counts');
 const single=newsMasonryPositions(heights,1);single.forEach((position,index)=>{assert.equal(position.column,1);if(index)assert.equal(position.top,single[index-1].top+heights[index-1]+16);});
 assert.deepEqual(newsMasonryPositions(heights.slice(0,20),2),positions.slice(0,20),'appending retains every existing placement');
});

function harness(t,heights=[300,160,200,120]){
 const original=Object.getOwnPropertyDescriptor(globalThis,'ResizeObserver'),observers=[],frames=new Map(),events=new Map();let nextFrame=0,scroll=0;
 class Observer{
  constructor(callback){this.callback=callback;this.observed=new Set();this.removed=[];this.closed=false;observers.push(this);}
  observe(node){this.observed.add(node);}unobserve(node){this.observed.delete(node);this.removed.push(node);}
  disconnect(){this.closed=true;this.observed.clear();}
 }
 Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,value:Observer});
 t.after(()=>original?Object.defineProperty(globalThis,'ResizeObserver',original):delete globalThis.ResizeObserver);
 const style=()=>({removeProperty(name){delete this[name.replace(/-([a-z])/gu,(_,letter)=>letter.toUpperCase())];}});
 const doc={activeElement:null,defaultView:null};
 const win={innerHeight:500,requestAnimationFrame(fn){const id=++nextFrame;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);},
  addEventListener(type,fn){events.set(type,fn);},removeEventListener(type,fn){if(events.get(type)===fn)events.delete(type);},
  getComputedStyle(){return {getPropertyValue:name=>name==='--news-columns'?String(root.columns):''};},scrollBy(x,y){assert.equal(x,0);scroll+=y;}};
 doc.defaultView=win;
 const root={dataset:{},style:style(),ownerDocument:doc,isConnected:true,columns:2,width:784,cards:[],listeners:new Map(),
  querySelectorAll(selector){assert.equal(selector,':scope > [data-news-stream-key]');return this.cards;},
  addEventListener(type,fn,capture){assert.equal(capture,true);this.listeners.set(type,fn);},
  removeEventListener(type,fn,capture){assert.equal(capture,true);if(this.listeners.get(type)===fn)this.listeners.delete(type);},
  getBoundingClientRect(){return {width:this.width,top:100-scroll,bottom:100-scroll+Number.parseFloat(this.style.height??'0')};}};
 const card=(height,id)=>({id,style:style(),height,isConnected:true,ownerDocument:doc,
  closest(){return this;},getBoundingClientRect(){const top=100-scroll+Number.parseFloat(this.style.top??'0');return {top,bottom:top+this.height,height:this.height,width:Number.parseFloat(this.style.width??'0')};}});
 root.cards=heights.map((height,index)=>card(height,index));
 const layout=new NewsMasonry(root);
 const flush=()=>{const pending=[...frames.values()];frames.clear();for(const fn of pending)fn(0);};
 return {root,doc,layout,observers,frames,events,flush,card,scroll:()=>scroll,scrollTo:value=>{scroll=value;}};
}
test('the controller measures final width, preserves order, sizes its container and reflows details or failed photos once',t=>{
 const h=harness(t),nodes=[...h.root.cards];h.layout.update();
 assert.deepEqual(h.root.cards,nodes);assert.equal(h.root.dataset.newsMasonry,'true');
 assert.ok(nodes.every(node=>node.style.width==='384px'));
 assert.deepEqual(nodes.map(node=>[node.style.insetInlineStart,node.style.top]),[['0px','0px'],['400px','0px'],['400px','176px'],['0px','316px']]);
 assert.equal(h.root.style.height,'436px','the continuation follows the actual lowest card');
 nodes[1].height=400;h.root.listeners.get('toggle')();h.root.listeners.get('load')();h.root.listeners.get('error')();
 assert.equal(h.frames.size,1);h.flush();assert.equal(nodes[2].style.top,'316px');assert.equal(nodes[3].style.top,'416px');assert.equal(h.root.style.height,'536px');
 const observer=h.observers[0];observer.callback([{target:h.root,contentRect:{width:784,height:536}}]);h.flush();
 observer.callback([{target:h.root,contentRect:{width:784,height:800}}]);assert.equal(h.frames.size,0,'container height changes do not create a ResizeObserver loop');
 h.layout.disconnect();
});
test('320px viewports use one unbroken column and append positions keep the first page intact',t=>{
 const h=harness(t),nodes=[...h.root.cards];h.layout.update();
 const before=nodes.map(node=>[node.style.top,node.style.insetInlineStart]);
 h.root.cards.push(h.card(180,5));h.layout.update();assert.deepEqual(nodes.map(node=>[node.style.top,node.style.insetInlineStart]),before);
 h.root.columns=1;h.root.width=292;h.events.get('resize')();h.flush();
 assert.equal(h.root.dataset.newsMasonry,undefined,'single-column reading uses the existing native grid');
 assert.equal(h.root.style.height,undefined);
 assert.ok(h.root.cards.every(node=>node.style.width===undefined&&node.style.insetInlineStart===undefined&&node.style.top===undefined));
 assert.deepEqual(h.root.cards.slice(0,4),nodes);
 h.scrollTo(200);const beforeReflow=h.scroll();
 h.root.cards[0].height=80;h.root.listeners.get('load')();h.flush();
 assert.equal(h.scroll(),beforeReflow,'mobile resize cannot issue JavaScript scroll compensation');
 for(let i=5;i<520;i++)h.root.cards.push(h.card(180,i));
 h.layout.update();
 assert.equal(h.root.cards.length,520);assert.deepEqual(h.root.cards.slice(0,4),nodes);
 assert.ok(h.root.cards.every(node=>node.style.top===undefined&&node.style.width===undefined),'long native column does not acquire absolute placement');
 h.root.columns=2;h.root.width=784;h.events.get('resize')();h.flush();
 assert.equal(h.root.dataset.newsMasonry,'true');
 assert.ok(h.root.cards.every(node=>node.style.width==='384px'&&Number.isFinite(Number.parseFloat(node.style.top))));
 h.layout.disconnect();
});
test('image/detail reflow retains the focused visible article and disconnect releases every observer and listener',t=>{
 const h=harness(t,[300,160,200,120,250]);h.layout.update();h.scrollTo(200);h.doc.activeElement=h.root.cards[2];
 const anchor=h.root.cards[2],before=anchor.getBoundingClientRect().top;
 h.root.cards[1].height=450;h.observers[0].callback([{target:h.root.cards[1]}]);h.flush();
 assert.equal(anchor.getBoundingClientRect().top,before);assert.ok(h.scroll()>200);
 const removed=h.root.cards.pop();removed.isConnected=false;h.layout.update();assert.ok(h.observers[0].removed.includes(removed));
 h.root.listeners.get('error')();assert.equal(h.frames.size,1);h.layout.disconnect();h.layout.disconnect();
 assert.equal(h.frames.size,0);assert.equal(h.observers[0].closed,true);assert.equal(h.events.size,0);assert.equal(h.root.listeners.size,0);
 assert.equal(h.root.dataset.newsMasonry,undefined);assert.equal(h.root.style.height,undefined);
 assert.ok(h.root.cards.every(node=>node.style.top===undefined&&node.style.width===undefined&&node.style.insetInlineStart===undefined));
 h.observers[0].callback([{target:h.root,contentRect:{width:500}}]);assert.equal(h.frames.size,0);
});
test('empty and unsupported-observer layouts keep a readable fallback and no abandoned scheduled frame',t=>{
 const h=harness(t,[]);h.layout.update();assert.equal(h.root.dataset.newsMasonry,undefined);assert.equal(h.root.style.height,undefined);h.layout.disconnect();
 Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,value:undefined});
 const next=new NewsMasonry(h.root);h.root.cards.push(h.card(120,1));next.update();assert.equal(h.root.style.height,'120px');
 h.root.cards=[];next.update();assert.equal(h.root.style.height,undefined);assert.equal(h.root.dataset.newsMasonry,undefined);next.disconnect();
});
test('News has one compact accessible toolbar and separate continuation/supporting regions, preserving original photo geometry',()=>{
 const html=readFileSync('public/iceo.html','utf8'),doc=parseDocument(html),nodes=DomUtils.findAll(node=>Boolean(node.attribs?.id),doc.children);
 const byId=id=>{const matches=nodes.filter(node=>node.attribs.id===id);assert.equal(matches.length,1,id);return matches[0];};
 const news=byId('discovery'),cards=byId('discovery-cards'),toolbar=byId('home-news-toolbar');
 for(const id of ['home-more-controls','home-local-cards'])assert.equal(byId(id).parent,news);
 assert.equal(cards.parent,news);assert.equal(toolbar.parent,news);
 const picker=byId('home-news-category'),dialog=byId('home-news-options');
 assert.equal(picker.name,'select');assert.equal(dialog.name,'dialog');assert.equal(dialog.attribs['aria-labelledby'],'home-news-dialog-title');
 assert.equal(byId('home-news-dialog-title').name,'h2');
 assert.equal(picker.attribs['aria-describedby'],'home-news-filter-progress');
 const description=byId('home-news-filter-progress');
 assert.equal(description.attribs.class,'sr-only');assert.equal(description.attribs['aria-live'],'off');
 let descriptionParent=description.parent;while(descriptionParent&&descriptionParent!==dialog)descriptionParent=descriptionParent.parent;
 assert.strictEqual(descriptionParent,dialog,'the actual reading progress description is inside the native modal');
 const browser=readFileSync('.build/src/iceo/browser.js','utf8');
 const progressStart=browser.indexOf("const progress = required('#home-news-progress');"),progressEnd=browser.indexOf('progress.title =',progressStart);
 assert.ok(progressStart>=0&&progressEnd>progressStart);
 for(const retainedCount of [0,2]){
  const live={textContent:''},inside={textContent:''};
  runInNewContext(browser.slice(progressStart,progressEnd),{server:{retainedCount,activeReceivedCount:3},visible:[{},{}],topCount:5,
   required:selector=>{assert.ok(['#home-news-progress','#home-news-filter-progress'].includes(selector));return selector==='#home-news-progress'?live:inside;},
   tr:(key,params)=>translateMessage('en',key,params)});
  const expected=retainedCount>0
   ?translateMessage('en','homeRetainedProgress',{visible:2,received:3,total:5})
   :translateMessage('en','homeShownProgress',{visible:2,total:5});
  assert.equal(inside.textContent,expected);
  assert.equal(inside.textContent,live.textContent,'the category description retains the exact current reading count');
 }
 let parent=picker.parent;while(parent&&parent!==dialog)parent=parent.parent;
 assert.strictEqual(parent,dialog,'the labelled category control belongs to the modal form');
 assert.equal(byId('home-news-options-toggle').attribs['aria-controls'],'home-news-options');
 assert.equal(byId('home-news-category-label').attribs.for,'home-news-category');
 assert.equal(byId('discovery-status').attribs['aria-live'],'polite');assert.equal(byId('home-news-progress').attribs['aria-live'],'off');
 const css=readFileSync('public/editorial-cards.css','utf8'),module=readFileSync('src/iceo/news-masonry.ts','utf8');
 assert.match(css,/#discovery-cards\[data-news-masonry=true\]\{display:block;position:relative;overflow-anchor:none\}/u);
 assert.match(css,/\.news-category:after\{[^}]*border:solid var\(--black\)[^}]*pointer-events:none/u);
 assert.match(css,/#home-news-category:focus-visible\{outline:2px solid var\(--reader-focus,var\(--black\)\)/u);
 assert.doesNotMatch(module,/\.sort\(|appendChild|insertBefore|gridRow|gridColumn|innerHTML/u);
 assert.match(css,/\.photo-editorial \.card-photo-frame\{aspect-ratio:16\/9;min-width:0;min-height:0/u);
 assert.match(css,/@media\(max-width:700px\)\{[\s\S]*?#discovery-cards\{--news-columns:1\}/u);
 const knowledgeCss=readFileSync('public/knowledge.css','utf8');
 assert.match(knowledgeCss,/#discovery-cards:not\(\[data-news-masonry=true\]\)>\.knowledge-card\{position:relative;margin:0\}/u,'native editorial cards participate in the single-column flow');
 assert.match(knowledgeCss,/#discovery-cards\[data-news-masonry=true\]>\.knowledge-card\{position:absolute;margin:0\}/u,'the approved desktop masonry keeps its placement');
 const compiled=readFileSync('.build/src/iceo/news-masonry.js','utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'');
 assert.equal(readFileSync('public/news-masonry.js','utf8'),compiled);
});

test('manual continuation awaits its page and focuses after final placement while automatic continuation preserves focus',async()=>{
 const source=readFileSync('.build/src/iceo/browser.js','utf8'),start=source.indexOf('async function showNewsPage('),end=source.indexOf("required('#discovery').addEventListener('click'",start);
 assert.ok(start>=0&&end>start);const body=source.slice(start,end);
 let laidOut=false,focuses=0,scrolls=0,requests=0,renders=0,finishNext;
 const old={dataset:{newsStreamKey:'old'},height:300};
 const heading={tabIndex:0,focus(options){assert.equal(laidOut,true);assert.equal(options.preventScroll,true);focuses++;},
  getBoundingClientRect(){assert.equal(laidOut,true);return {top:-140,bottom:-100};},
  scrollIntoView(options){assert.equal(options.block,'nearest');assert.equal(options.behavior,'auto');scrolls++;}};
 const added={dataset:{newsStreamKey:'new-manual'},height:160,querySelector(selector){assert.equal(selector,'h3');return heading;}};
 const automatic={dataset:{newsStreamKey:'new-auto'},height:200,querySelector(){throw Error('automatic continuation must not move focus');}};
 let nodes=[old],state={loading:false,error:null,canContinue:true,limitReached:false,manualContinuation:false,activeReceivedCount:1,retainedCount:0,page:{nextCursor:'next'},items:[old]};
 let placements=newsMasonryPositions(nodes.map(node=>node.height),2),language='en';
 const announcement={textContent:''};
 const context={document:{visibilityState:'visible',body:{dataset:{entryView:'start'}}},innerHeight:700,newsSourceScope:'all',newsFilter:'all',newsPeriod:'today',newsInteractionRevision:0,contextualCity:{id:'683506'},contextualCountry:null,
  newsContinuation:{view:()=>state,next(recoverExpired){
   assert.equal(recoverExpired,true);requests++;state={...state,loading:true};return new Promise(resolve=>{finishNext=items=>{state={...state,loading:false,activeReceivedCount:items.length,items};resolve();};});
  }},
  required:selector=>{assert.equal(selector,'#discovery-cards');return {querySelectorAll:()=>nodes};},
  renderDiscovery:()=>{
   assert.deepEqual(state.items.slice(0,nodes.length),nodes,'existing DOM articles retain their prefix');
   const next=newsMasonryPositions(state.items.map(node=>node.height),2);
   assert.deepEqual(next.slice(0,placements.length),placements,'existing geometry survives append');
   placements=next;nodes=[...state.items];laidOut=true;renders++;
  },
  announcement,getLocale:()=>language,tr:(key,params)=>translateMessage(language,key,params)};
 runInNewContext(body+'\nthis.manual = showNewsPage(true);',context);
 assert.equal(requests,1);assert.equal(renders,0);assert.equal(focuses,0);assert.equal(scrolls,0);assert.deepEqual(nodes,[old]);
 finishNext([old,added]);await context.manual;
 assert.equal(renders,1);assert.equal(focuses,1);assert.equal(scrolls,1);assert.equal(heading.tabIndex,-1);
 assert.deepEqual(nodes,[old,added]);assert.equal(announcement.textContent,'More current reports are available below.');
 const manualAnnouncement=announcement.textContent;laidOut=false;
 runInNewContext('this.automatic = showNewsPage(false);',context);
 assert.equal(requests,2);assert.equal(renders,1);assert.equal(focuses,1);assert.deepEqual(nodes,[old,added]);
 finishNext([old,added,automatic]);await context.automatic;
 assert.equal(renders,2);assert.equal(focuses,1);assert.equal(scrolls,1);assert.equal(announcement.textContent,manualAnnouncement);
 assert.deepEqual(nodes,[old,added,automatic]);
 // A late page for a different language must not rerender or focus the previous context.
 laidOut=false;runInNewContext('this.changedContext = showNewsPage(true);',context);language='ro';
 finishNext([...nodes,{dataset:{newsStreamKey:'late'},height:100}]);await context.changedContext;
 assert.equal(renders,2);assert.equal(focuses,1);assert.equal(scrolls,1);assert.equal(nodes.length,3);
 const render=source.slice(source.indexOf('function renderDiscovery()'),source.indexOf('async function showNewsPage('));
 assert.ok(render.indexOf('newsMasonry.update()')>=0);assert.ok(render.indexOf('observeNewsStream(sentinel')>=0);assert.ok(render.indexOf('for (const anchor of anchors)')>=0);
 assert.ok(render.indexOf('newsMasonry.update()')<render.indexOf('observeNewsStream(sentinel'));
 assert.ok(render.indexOf('newsMasonry.update()')<render.indexOf('for (const anchor of anchors)'));
});

test('the compiled source restriction applies without changing reader language and returns focus to the visible filter action',()=>{
 const fixture=newsFilterControls({category:'all',period:'today',sourceScope:'all'}),{elements,document,language}=fixture;
 elements.trigger.click();elements.source.focus();elements.source.value='edition';elements.source.dispatchEvent(new Event('change'));
 assert.deepEqual(fixture.read(),{category:'all',period:'today',sourceScope:'all'});assert.equal(fixture.commits.length,0);
 assert.equal(language.value,'ro');assert.equal(language.changes,0);
 assert.equal(fixture.submit(),false);assert.equal(elements.dialog.open,false);
 assert.deepEqual(fixture.read(),{category:'all',period:'today',sourceScope:'edition'});assert.equal(fixture.commits.length,1);
 assert.strictEqual(document.activeElement,elements.trigger);assert.equal(elements.trigger.focusOptions.preventScroll,true);
 assert.equal(language.value,'ro');assert.equal(language.changes,0);
 elements.trigger.click();elements.source.value='all';elements.close.click();
 assert.equal(fixture.read().sourceScope,'edition','closing the draft cannot change the active source restriction');
 assert.equal(fixture.commits.length,1);assert.strictEqual(document.activeElement,elements.trigger);
 assert.doesNotMatch(fixture.binding,/home-news-english/u);
});

test('the mixed reader keeps category rounds and inserts separate general-interest cards between news stories',()=>{
 const source=readFileSync('.build/src/iceo/browser.js','utf8'),renderStart=source.indexOf('function renderDiscovery()');
 const start=source.indexOf('const inlinePage = server.page;',renderStart),end=source.indexOf('if (!visible.length && loadingPhase',start);
 assert.ok(renderStart>=0&&start>renderStart&&end>start);
 const body=source.slice(start,end),now=Date.parse('2026-11-23T12:00:00.000Z');
 const A='04000000',B='13000000',C='05000000',D='06000000',newsCategories=[A,B,C];
 const originals=Array.from({length:80},(_,index)=>{
  const card=Object.freeze({id:'original-'+index,title:'Original article '+index,sourceUrl:'https://www.theguardian.com/world/2026/nov/23/inline-fixture-'+index,date:new Date(now-index*1000).toISOString(),observedAt:new Date(now).toISOString(),contentHash:index.toString(16).padStart(64,'0')});
  return Object.freeze(index%7===0?{kind:'local',key:'news-'+index,category:newsCategories[index%3],card}:{kind:'global',key:'news-'+index,category:newsCategories[index%3],view:Object.freeze({card})});
 });
 const originalsBefore=JSON.stringify(originals),originalCard=item=>item.kind==='global'?item.view.card:item.card;
 const sequence=nodes=>nodes.map(node=>node.fixtureKind==='knowledge'?'knowledge:'+node.card.id:node.dataset.newsStreamKey);
 const facts=nodes=>nodes.filter(node=>node.fixtureKind==='knowledge');
 const catalogue=[A,B,C,D,D,D].map((category,index)=>({...structuredClone(KNOWLEDGE_CARDS[0]),id:'nf-renderer-fact-'+index,category}));
 function harness(catalog=catalogue){
  const host={children:[],append(node){this.children.push(node);}};
  function newsNode(card){
   const heading={setAttribute(){},after(){}},topic={},link={},details={};
   return {fixtureKind:'news',card,dataset:{},querySelector:selector=>selector==='h3'?heading:selector==='.card-topic'?topic:selector==='.card-content > .source-link'?link:selector==='.evidence > summary'?details:null};
  }
  const context={
   server:{readingId:1,queuedCount:0,rounds:[],newsExhausted:false,retainedCount:0,page:{epoch:17,revision:9,startedAt:new Date(now).toISOString(),language:'en',sourceScope:'all',cityId:'683506',countryCode:'RO',filter:'all',period:'recent',day:null}},
   now,language:'en',newsSourceScope:'all',newsSelection:'browse',categoryBrowsing:true,topCount:80,readingTotal:80,visible:[],host,document:{body:{dataset:{}}},
   contextualCity:{id:'683506',name:'Bucharest',countryCode:'RO'},inlineKnowledgeSeen:new Set(),inlineKnowledgeContext:'',inlineKnowledgeSelection:[],inlineReadingOrder:new KnowledgeReadingOrder(),generalReadingOrder:new GeneralKnowledgeReadingOrder(),independentIds:new Set(),
   pageItemByKey:new Map(originals.map(item=>[item.key,{kind:item.kind,key:item.key,category:item.category,card:originalCard(item)}])),
   newsContinuation:{editionFor:key=>{assert.ok(context.pageItemByKey.has(key));return context.server.page;},updatesFor:key=>{assert.ok(context.pageItemByKey.has(key));return [];},currentSourcesFor:key=>{assert.ok(context.pageItemByKey.has(key));return null;},setVisibleTailCategory:category=>{context.actualTailCategory=category;}},
   newsReadingUpdatesNode,confirmedReadingFields:()=>null,reviewedBriefForCurrentSources,newsroomEdition:{reading(){throw Error('Missing source receipts must not claim an editorial reading');}},
   displayedBriefs:new Map(),
   deferAutomatic:false,sourcePresentation(){},editorialTranslations:{register(){}},presentEditorialSource(){},
   newsStorySourcesNode(){throw Error('Ungrouped originals must not create a source-group disclosure');},
   readingCatalog:knowledgeCatalogForReading(catalog,'en'),selectInlineKnowledge,orderGeneralKnowledge,appendEligibleKnowledge,isInlineKnowledgeCurrent,newsPublishedInDay,historyWrites:0,
   writeKnowledgeSeen:seen=>{assert.ok(seen instanceof Set);context.historyWrites++;return true;},
   knowledgeCardNode:(card,scope)=>({fixtureKind:'knowledge',card,scope,dataset:{newsCategory:card.category}}),
   cardNode:view=>newsNode(view.card),localCardNode:card=>newsNode(card),
   newsOriginalLanguage,newsSourceEvidenceEpoch,languageLabel:language=>language,make:(_tag,className,textContent)=>({className,textContent,dataset:{}}),
   editionCardSignature:card=>card.id,editionStorySignature:view=>view.card.id,newsCategoryLabel:category=>category,tr:key=>key,
  };
  runInNewContext('function renderInline(){\n'+body+'\n}',context);
  return {context,render(count){
   const pool=originals.filter(item=>context.server.page.filter==='all'||item.category===context.server.page.filter);
   context.visible=pool.slice(0,count);context.topCount=pool.length;context.readingTotal=pool.length;
   const width=context.server.page.filter==='all'?3:1;
   context.server.newsExhausted=context.visible.length===pool.length;
   context.server.rounds=Array.from({length:Math.ceil(context.visible.length/width)},(_,index)=>{
    const start=index*width,end=Math.min(start+width,context.visible.length);
    return {start,end,categories:context.visible.slice(start,end).map(item=>item.category),complete:end%width===0||end===pool.length};
   });
   host.children=[];runInNewContext('renderInline();',context);
   const nodes=[...host.children],news=nodes.filter(node=>node.fixtureKind==='news');
   assert.equal(news.length,context.visible.length);news.forEach((node,index)=>{assert.strictEqual(node.card,originalCard(pool[index]));assert.equal(node.dataset.newsStreamKey,pool[index].key);});
   const frontier=(context.categoryBrowsing?nodes:news).at(-1);
   assert.equal(context.actualTailCategory,frontier?.dataset.newsCategory??null,'editorial interludes leave the general news continuation order intact');
   return nodes;
  }};
 }
 // This isolated renderer explicitly enables mixing; homepage intent is tested through its compiled selection block elsewhere.
 const h=harness();let previous=h.render(2);const selected=h.context.inlineKnowledgeSelection;
 assert.equal(selected.length,6);assert.equal(facts(previous).length,0,'a partial first round cannot inject a repeated category');
 for(const count of [20,40,60,80]){
  const next=h.render(count);
  assert.deepEqual(sequence(next).slice(0,previous.length),sequence(previous),'the full mixed prefix stays fixed at '+count+' news');
  assert.strictEqual(h.context.inlineKnowledgeSelection,selected);previous=next;
 }
 assert.equal(facts(previous).length,6,'all eligible facts remain reachable after their news queues are exhausted');
 assert.equal(new Set(sequence(previous)).size,previous.length);assert.equal(h.context.inlineKnowledgeSeen.size,0);assert.equal(h.context.historyWrites,0);
 assert.deepEqual(sequence(h.render(80)),sequence(previous));
 const first=harness().render(20),firstFacts=facts(first);
 assert.equal(firstFacts.length,3);assert.ok(firstFacts.every(node=>node.card.category===D));
 assert.deepEqual(firstFacts.map(node=>first.slice(0,first.indexOf(node)).filter(prior=>prior.fixtureKind==='news').length),[3,6,9],
  'category D fills a complete round, not an unconditional eleven-news slot');
 const seen=new Set(facts(previous).filter(node=>node.card.category===D).map(node=>node.card.id));
 for(const id of seen)h.context.inlineKnowledgeSeen.add(id);
 h.context.server.page={...h.context.server.page,filter:A};
 const filtered=h.render(20);assert.equal(facts(filtered).length,0);assert.equal(h.context.inlineKnowledgeSelection.length,1);
 const filteredEnd=h.render(27);assert.equal(facts(filteredEnd).length,1);
 assert.ok(filteredEnd.every(node=>node.dataset.newsCategory===A),'the selected category applies to both news and knowledge');
 assert.equal(h.context.inlineKnowledgeSeen.size,seen.size);assert.equal(h.context.historyWrites,0);
 const reserved=harness();reserved.context.independentIds.add(firstFacts[0].card.id);
 assert.ok(facts(reserved.render(40)).every(node=>!reserved.context.independentIds.has(node.card.id)),'independent identities do not duplicate inline');
 const firstD=firstFacts[0].card.id,expires=now+1000;
 const expiring=harness(catalogue.map(card=>({...card,reviewBy:new Date(card.id===firstD?expires:now+10000).toISOString()})));
 assert.equal(facts(expiring.render(2)).length,0);const slots=expiring.context.inlineKnowledgeSelection;
 expiring.context.now=expires;
 const afterExpiry=expiring.render(20),shown=facts(afterExpiry);
 assert.strictEqual(expiring.context.inlineKnowledgeSelection,slots,'expiry preserves assigned selection slots');
 assert.equal(shown.length,2);assert.ok(shown.every(node=>node.card.id!==firstD));
 assert.deepEqual(shown.map(node=>afterExpiry.slice(0,afterExpiry.indexOf(node)).filter(prior=>prior.fixtureKind==='news').length),[6,9],
  'an expired fact is hidden without moving later facts into its previous round');
 assert.ok(facts(expiring.render(40)).every(node=>node.card.id!==firstD));assert.equal(expiring.context.historyWrites,0);
 const day={date:'2026-11-23',timeZone:'UTC',start:'2026-11-23T00:00:00.000Z',end:'2026-11-24T00:00:00.000Z'};
 const todayCards=catalogue.filter(card=>card.category===D).map((card,index)=>({...card,reviewedAt:'2026-11-21T00:00:00.000Z',reviewBy:'2026-11-25T00:00:00.000Z',...(index===0?{publishAt:'2026-11-23T09:00:00.000Z'}:index===1?{publishAt:'2026-11-22T23:59:59.000Z'}:{})}));
 const strict=harness(todayCards);strict.context.server.page={...strict.context.server.page,period:'today',day};
 assert.deepEqual(facts(strict.render(20)).map(node=>node.card.id),[todayCards[0].id],'Today admits only an explicit publication date from that day');
 assert.equal(strict.context.inlineKnowledgeSelection.length,1);
 strict.context.now=Date.parse('2026-11-24T00:00:01.000Z');
 strict.context.server.page={...strict.context.server.page,day:{date:'2026-11-24',timeZone:'UTC',start:'2026-11-24T00:00:00.000Z',end:'2026-11-25T00:00:00.000Z'}};
 assert.equal(facts(strict.render(20)).length,0,'prior-day editorial slots cannot reappear at local midnight');
 const general=harness();general.context.categoryBrowsing=false;
 const positions=nodes=>facts(nodes).map(fact=>nodes.slice(0,nodes.indexOf(fact)).filter(n=>n.fixtureKind==='news').length);
 let prefix=[];
 for(const count of [6,7,16,20,27,40]){
  const nodes=general.render(count);
  assert.deepEqual(positions(nodes),[7,16,27,34].filter(boundary=>boundary<=count));
  assert.deepEqual(sequence(nodes).slice(0,prefix.length),prefix,'published slots remain stable when adding stories');
  assert.ok(facts(nodes).every(node=>node.dataset.editionPart==='knowledge'));
  assert.deepEqual(nodes.filter(node=>node.fixtureKind==='news').map(node=>node.dataset.newsStreamKey),originals.slice(0,count).map(item=>item.key));
  prefix=sequence(nodes);
 }
 const todaysGeneral=harness(todayCards);todaysGeneral.context.categoryBrowsing=false;
 todaysGeneral.context.server.page={...todaysGeneral.context.server.page,period:'today',day};
 const todayInterludes=facts(todaysGeneral.render(40));
 assert.deepEqual(new Set(todayInterludes.map(node=>node.card.id)),new Set(todayCards.map(card=>card.id)));
 assert.ok(todayInterludes.every(node=>node.dataset.editionPart==='knowledge'),'current evergreen and prior publications are separately labelled from today’s news');
 assert.equal(JSON.stringify(originals),originalsBefore);
});


test('automatic single-column continuation reveals an appended news tail skipped by native anchoring, without focusing or overriding navigation',async()=>{
 const source=readFileSync('.build/src/iceo/browser.js','utf8'),start=source.indexOf('async function showNewsPage('),end=source.indexOf("required('#discovery').addEventListener('click'",start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end);
 async function scenario({endBottom=-645,tailBottom=-734,delta=1069,desktop=false,away=false,changed=false,deferred=false,empty=false,initialTop=-214}={}){
  const reveals=[],old={dataset:{newsStreamKey:'old'},getBoundingClientRect:()=>({bottom:-800})};
  const added={dataset:{newsStreamKey:'new'},isConnected:true,getBoundingClientRect:()=>({top:tailBottom-400,bottom:tailBottom}),scrollIntoView:options=>reveals.push({...options}),querySelector(){throw Error('automatic continuation must not focus a heading');}};
  let nodes=[old],appended=false,state={loading:false,error:null,canContinue:true,limitReached:false,manualContinuation:false,page:{nextCursor:'next'},items:[old]};
  const viewport={scrollY:168596,innerHeight:844},documentBody={dataset:{entryView:'start'}};
  const control={getBoundingClientRect:()=>appended?{top:endBottom-77,bottom:endBottom}:{top:initialTop-17,bottom:initialTop+44}};
  const doc={visibilityState:'visible',body:documentBody,documentElement:{},defaultView:viewport,activeElement:documentBody,getElementById:id=>id==='home-more-controls'?control:null};
  const target={ownerDocument:doc,dataset:{newsMasonry:desktop?'true':undefined,newsroomReadings:deferred?'pending':'ready'},querySelectorAll:()=>nodes,contains:()=>false};
  const context={document:doc,newsSourceScope:'all',newsFilter:'all',newsPeriod:'today',newsInteractionRevision:0,contextualCity:{id:'683506'},contextualCountry:null,focusAfterNewsroomPresentation:null,getLocale:()=> 'ro',
   newsContinuation:{view:()=>state,next:async()=>{viewport.scrollY+=delta;if(away)doc.activeElement={};if(changed)context.newsInteractionRevision++;state={...state,items:empty?[old]:[old,added]};}},
   required:()=>target,renderDiscovery:()=>{if(!deferred){nodes=[...state.items];appended=true;}}};
  runInNewContext(body+'\nthis.automatic = showNewsPage(false);',context);
  await context.automatic;
  if(deferred&&!changed){assert.equal(reveals.length,0);nodes=[...state.items];appended=true;target.dataset.newsroomReadings='ready';context.focusAfterNewsroomPresentation?.();}
  return reveals;
 }
 assert.deepEqual(await scenario(),[{block:'start',behavior:'instant'}]);
 assert.deepEqual(await scenario({deferred:true}),[{block:'start',behavior:'instant'}]);
 for(const options of [{desktop:true},{endBottom:20},{tailBottom:20},{delta:-100},{delta:2000},{away:true},{changed:true},{empty:true},{endBottom:-900},{initialTop:1700}])assert.deepEqual(await scenario(options),[],JSON.stringify(options));
});

async function duplicateContinuationScenario({duplicate=true,advanced=true,manual=true,delta=0,desktop=false,away=false,changed=false,deferred=false,atBottom=true,initialBottom=-513.265625,endBottom=-513.265625,lastBottom=-602.265625,error=null,hasCursor=true,canContinue=true,knowledgeBottom=null,limitReached=false,loading=false,sameCursor=false,hidden=false,replacedPage=false}={}){
 const source=readFileSync('.build/src/iceo/browser.js','utf8'),start=source.indexOf('async function showNewsPage('),end=source.indexOf("required('#discovery').addEventListener('click'",start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end);
  const reveals=[],old={dataset:{newsStreamKey:'old'},isConnected:true,getBoundingClientRect:()=>({bottom:lastBottom,top:lastBottom-400})};
  const knowledge=knowledgeBottom===null?null:{dataset:{knowledgeId:'fact'},isConnected:true,getBoundingClientRect:()=>({bottom:knowledgeBottom,top:knowledgeBottom-300})};
  const added={dataset:{newsStreamKey:'new'},isConnected:true,getBoundingClientRect:()=>({bottom:lastBottom,top:lastBottom-400}),scrollIntoView:options=>reveals.push(['news',options.block,options.behavior])};
  let nodes=[old],appended=false,state={loading:false,error:null,canContinue:true,limitReached:false,manualContinuation:false,page:{nextCursor:'prior'},items:[old]};
  const viewport={scrollY:178366,innerHeight:844},documentBody={dataset:{entryView:'start'}};
  const control={hidden,getBoundingClientRect:()=>appended?{top:endBottom-77,bottom:endBottom}:{top:initialBottom-77,bottom:initialBottom},scrollIntoView:options=>reveals.push(['controls',options.block,options.behavior])};
  const doc={visibilityState:'visible',body:documentBody,documentElement:{},scrollingElement:{get scrollHeight(){return viewport.scrollY+viewport.innerHeight+(atBottom?0:100)}},defaultView:viewport,activeElement:documentBody,getElementById:id=>id==='home-more-controls'?control:null};
  const target={ownerDocument:doc,dataset:{newsMasonry:desktop?'true':undefined,newsroomReadings:deferred?'pending':'ready'},querySelectorAll:selector=>selector.includes(',')&&knowledge?[...nodes,knowledge]:nodes,contains:()=>false};
  const context={document:doc,newsSourceScope:'all',newsFilter:'all',newsPeriod:'recent',newsInteractionRevision:0,contextualCity:null,contextualCountry:'US',focusAfterNewsroomPresentation:null,getLocale:()=> 'en',
   newsContinuation:{view:()=>state,next:async()=>{viewport.scrollY+=delta;if(away)doc.activeElement={};if(changed)context.newsInteractionRevision++;state={...state,error,canContinue,limitReached,loading,manualContinuation:manual,page:advanced?{nextCursor:hasCursor?sameCursor?'prior':'next':null}:state.page,items:duplicate?[old]:[old,added]};}},
   required:()=>target,renderDiscovery:()=>{if(!deferred){nodes=[...state.items];appended=true;}}};
  runInNewContext(body+'\nthis.automatic=showNewsPage(false);',context);
  await context.automatic;
  if(deferred&&!changed){assert.equal(reveals.length,0);nodes=[...state.items];appended=true;target.dataset.newsroomReadings='ready';if(replacedPage)state={...state,page:{nextCursor:'another'}};context.focusAfterNewsroomPresentation?.();}
  return reveals;
}
test('duplicate-only continuation recovers the actual offscreen control at the empty mobile document boundary',async()=>{
 const scenario=duplicateContinuationScenario;
 // Geometry from live browser run 49013050806: 368 news, 390x844,
 // scroll=maxScroll=178366, controls bottom=-513.265625, tail bottom=-602.265625.
 assert.deepEqual(await scenario(),[['controls','end','instant']]);
 assert.deepEqual(await scenario({deferred:true}),[['controls','end','instant']]);
 assert.deepEqual(await scenario({duplicate:false}),[['news','start','instant']]);
 for(const x of [{advanced:false},{manual:false},{delta:-10},{desktop:true},{away:true},{changed:true},{atBottom:false},{initialBottom:10},{endBottom:10},{endBottom:-900},{lastBottom:10},{error:'unavailable'},{hasCursor:false},{canContinue:false}])assert.deepEqual(await scenario(x),[],JSON.stringify(x));
});

for(const options of [
 {delta:491,atBottom:false,initialBottom:-396.953125,endBottom:-887.953125,lastBottom:-976.953125},
 {delta:491,atBottom:false,initialBottom:94.046875,endBottom:-396.953125,lastBottom:-485.953125},
 {delta:491,atBottom:false,initialBottom:-396.953125,endBottom:-887.953125,lastBottom:-976.953125,deferred:true},
 {delta:10,atBottom:false,knowledgeBottom:-30},
])test('duplicate-only mobile scan keeps the real control reachable after bounded forward motion '+JSON.stringify(options),async()=>{
 assert.deepEqual(await duplicateContinuationScenario(options),[['controls','nearest','instant']]);
});

test('moving duplicate recovery retains cursor ownership, navigation, content and viewport guards',async()=>{
 const observed={delta:491,atBottom:false,initialBottom:-396.953125,endBottom:-887.953125,lastBottom:-976.953125};
 for(const options of [{duplicate:false},{advanced:false},{sameCursor:true},{manual:false},{delta:-10},{delta:1689},
  {desktop:true},{away:true},{changed:true},{initialBottom:-601},{initialBottom:1600},{endBottom:10},{lastBottom:10},
  {knowledgeBottom:20},{knowledgeBottom:900},{error:'unavailable'},{hasCursor:false},{canContinue:false},{limitReached:true},
  {loading:true},{hidden:true},{deferred:true,replacedPage:true}]){
  assert.deepEqual(await duplicateContinuationScenario({...observed,...options}),[],JSON.stringify(options));
 }
});
