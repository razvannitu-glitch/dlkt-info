import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const compiled=readFileSync(new URL('../.build/src/entry/reload.js',import.meta.url),'utf8').replace(/^export \{\};\r?\n?/gmu,'');
const script=new Script(compiled,{filename:'entry-reload.js'});
function harness({type='reload',hash='',pathname='/',restoration='auto',legacyOnly=false,legacyType=0}={}){
 const window=new EventTarget(),document=new EventTarget(),frames=new Map();
 let scroll=900,id=0,calls=0;
 Object.assign(window,{location:{hash,pathname},history:{scrollRestoration:restoration},
  performance:{...(legacyOnly?{}:{getEntriesByType:name=>name==='navigation'?[{type}]:[]}),navigation:{type:legacyType}},
  scrollTo(options){assert.equal(options.top,0);assert.equal(options.left,0);assert.equal(options.behavior,'instant');scroll=0;calls++;},
  requestAnimationFrame(fn){frames.set(++id,fn);return id;},cancelAnimationFrame(n){frames.delete(n);}});
 script.runInNewContext({window,document});
 return {window,document,get scroll(){return scroll},get calls(){return calls},setScroll(value){scroll=value},
  fire(target,type,persisted=false){const e=new Event(type);Object.defineProperty(e,'persisted',{value:persisted});target.dispatchEvent(e);},
  frame(){const f=[...frames.values()];frames.clear();for(const callback of f)callback();},frames};
}
test('plain homepage reload resets before and after the browser restores the previous position',()=>{
 const h=harness();assert.equal(h.scroll,0);assert.equal(h.window.history.scrollRestoration,'manual');
 h.setScroll(600);h.fire(h.document,'DOMContentLoaded');assert.equal(h.scroll,0);
 h.setScroll(750);h.fire(h.window,'load');assert.equal(h.scroll,0);
 h.setScroll(810);h.fire(h.window,'pageshow');assert.equal(h.scroll,0);
 h.setScroll(700);h.frame();assert.equal(h.scroll,0);
 h.setScroll(900);h.frame();assert.equal(h.scroll,0);
 assert.equal(h.window.history.scrollRestoration,'auto');assert.equal(h.frames.size,0);
 h.setScroll(300);h.fire(h.window,'load');assert.equal(h.scroll,300);
});
test('ordinary navigation, back forward, deep links and other pages are not affected',()=>{
 for(const opts of [{type:'navigate'},{type:'back_forward'},{hash:'#know/example'},{hash:'#saved'},{hash:'#briefing'},{pathname:'/wallet'}]){
  const h=harness(opts);assert.equal(h.calls,0);assert.equal(h.scroll,900);assert.equal(h.window.history.scrollRestoration,'auto');
 }
});
test('real user interaction or a new fragment cancels all remaining resets and restores navigation policy',()=>{
 for(const event of ['wheel','touchstart','pointerdown','keydown','hashchange','pagehide']){
  const h=harness();h.fire(h.window,'pageshow');h.fire(h.window,event);h.setScroll(350);h.frame();h.fire(h.window,'load');
  assert.equal(h.scroll,350,event);assert.equal(h.window.history.scrollRestoration,'auto',event);assert.equal(h.frames.size,0,event);
 }
 const restored=harness({restoration:'manual'});restored.fire(restored.window,'pageshow',true);assert.equal(restored.window.history.scrollRestoration,'manual');
});
test('homepage loads the independent synchronous guard before CSS; no styling or data dependency',()=>{
 const html=readFileSync(new URL('../public/iceo.html',import.meta.url),'utf8');
 const tag='<script src="/entry-reload.js"></script>';assert.equal(html.split(tag).length,2);
 assert.ok(html.indexOf(tag)<html.indexOf('rel="stylesheet"'));
});

test('legacy navigation timing supports reload without overriding modern history navigation',()=>{
 const old=harness({legacyOnly:true,legacyType:1});assert.equal(old.scroll,0);
 for(const legacyType of [0,2,255]){const h=harness({legacyOnly:true,legacyType});assert.equal(h.calls,0);}
 const modern=harness({type:'back_forward',legacyType:1});assert.equal(modern.calls,0);
 const linked=harness({legacyOnly:true,legacyType:1,hash:'#know/example'});assert.equal(linked.calls,0);
});

test('compact editorial rail keeps the live summary outside a closed labelled modal with secondary source controls',()=>{
 const html=readFileSync(new URL('../public/iceo.html',import.meta.url),'utf8');
 const rail=html.slice(html.indexOf('<header class="discovery-heading"'),html.indexOf('<p id="discovery-status"'));
 const headingEnd=rail.indexOf('</header>'),toolbarStart=rail.indexOf('<div id="home-news-toolbar"');
 assert.ok(headingEnd>0&&toolbarStart>headingEnd);
 const heading=rail.slice(0,headingEnd);
 assert.match(heading,/class="news-heading-actions"/u);
 for(const id of ['entry-title','discovery-refresh','home-news-options-toggle'])assert.ok(heading.includes('id="'+id+'"'),id+' belongs to the single heading rail');
 assert.ok(heading.indexOf('id="discovery-refresh"')<heading.indexOf('id="home-news-options-toggle"'),'refresh then filters retain the native focus order');
 for(const id of ['home-news-category','home-news-options','home-news-options-toggle','home-news-language','home-location','home-city','home-news-progress','discovery-details'])assert.equal(rail.split('id="'+id+'"').length,2,id);
 const start=rail.indexOf('<dialog id="home-news-options"'),end=rail.indexOf('</dialog>',start);
 assert.ok(start>=0&&end>start,'Filters is a native dialog, outside the reading flow while closed');
 const filters=rail.slice(start,end),opening=filters.slice(0,filters.indexOf('>')+1);
 assert.match(opening,/aria-labelledby="home-news-dialog-title"/u);assert.doesNotMatch(opening,/\sopen(?:[=>\s]|$)/u);
 for(const id of ['home-news-selection','home-news-progress','home-news-options-toggle'])assert.ok(rail.indexOf('id="'+id+'"')<start,id);
 assert.match(rail,/<button id="home-news-options-toggle"[^>]+aria-haspopup="dialog"[^>]+aria-controls="home-news-options"[^>]+aria-expanded="false"/u);
 for(const id of ['home-news-category','home-news-period','home-news-language','home-location','home-city','discovery-details','home-news-reset','home-news-apply'])assert.ok(filters.includes('id="'+id+'"'),id);
 const advanced=filters.indexOf('<details id="home-news-advanced"');assert.ok(advanced>0);
 for(const id of ['home-news-category','home-news-period'])assert.ok(filters.indexOf('id="'+id+'"')<advanced,id+' stays primary');
 for(const id of ['home-news-language','home-location','home-city','discovery-details'])assert.ok(filters.indexOf('id="'+id+'"')>advanced,id+' stays secondary');
 assert.doesNotMatch(filters.slice(advanced,filters.indexOf('>',advanced)+1),/\sopen(?:[=>\s]|$)/u);
 assert.ok(filters.indexOf('class="news-context-line"')>filters.indexOf('id="home-news-language"'));
 assert.match(filters,/id="home-news-category-label" class="news-control-label" for="home-news-category"/u);
 assert.match(filters,/id="home-news-language-caption" class="news-control-label" for="home-news-source-scope"/u);
 assert.match(filters,/id="home-news-reset"[^>]+type="button"/u);assert.match(filters,/id="home-news-apply"[^>]+type="submit"/u);
 assert.match(rail,/id="home-city"[^>]+aria-controls="place-dialog"/u);
 assert.doesNotMatch(rail,/home-news-english/u);
});

test('homepage context is compact; settings remain in one logical menu',()=>{
 const html=readFileSync(new URL('../public/iceo.html',import.meta.url),'utf8');
 const rail=html.slice(html.indexOf('<section id="today-glance"'),html.indexOf('<main id="reader-content"'));
 const menu=html.slice(html.indexOf('<nav id="header-navigation"'),html.indexOf('</header>'));
 const ids=['glance-date','glance-city','glance-weather-quick','glance-forex-quick'];
 let previous=-1;
 for(const id of ids){
  const marker='id="'+id+'"';assert.equal(rail.split(marker).length,2,id);
  const position=rail.indexOf(marker);assert.ok(position>previous,'logical control order: '+id);previous=position;
 }
 assert.match(rail,/id="glance-city"[^>]+aria-controls="place-dialog"/u);
 assert.match(rail,/id="glance-weather-quick"[^>]+aria-controls="glance-detail"/u);
 assert.match(rail,/id="glance-forex-quick"[^>]+aria-controls="glance-detail"/u);
 assert.match(menu,/id="glance-read"[^>]+aria-controls="glance-list"/u);
 let menuPosition=-1;
 for(const id of ['glance-read','reader-language','reader-theme-toggle']){
  const marker='id="'+id+'"';assert.equal(html.split(marker).length,2,id);assert.ok(!rail.includes(marker),id);
  assert.ok(menu.indexOf(marker)>menuPosition,id);menuPosition=menu.indexOf(marker);
 }
});
