import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../public/iceo.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/header.css',import.meta.url),'utf8');
const theme=readFileSync(new URL('../public/reader-theme.css',import.meta.url),'utf8');
const reader=readFileSync(new URL('../public/iceo.js',import.meta.url),'utf8');
const glance=readFileSync(new URL('../public/glance-browser.js',import.meta.url),'utf8');
const source=readFileSync(new URL('../src/glance/browser.ts',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/iceo/news-page.ts',import.meta.url),'utf8');

test('editorial stream precedes verified local utility cards in one scroll',()=>{
 const local=html.indexOf('<div id="home-local-cards"></div>'),stream=html.indexOf('<div id="discovery-cards"'),pagination=html.indexOf('<div id="home-more-controls"'),extras=html.indexOf('<div id="home-local-extras">');
 assert.ok(stream>0&&stream<pagination&&pagination<local&&local<extras);
 assert.match(reader,/reconcileDiscovery\(support, supportHost\);/);
 assert.match(reader,/reconcileDiscovery\(extras, extrasHost\);/);
 assert.match(reader,/extrasHost\.append\(commercialCardNode\(/);
 assert.match(reader,/extrasHost\.append\(details\)/);
 assert.match(reader,/local\.supporting\.length > 0 \|\| localNewsCount > 0/);
 assert.doesNotMatch(reader,/home-local-more|remainingLocal|local\.supporting\.slice\(2\)/,'all selected local cards stay directly in the continuous grid');
});
test('backend groups the complete corpus before finite NF selection or browsing rounds and page projection',()=>{
 const engine=readFileSync(new URL('../src/iceo/iceo-edition-engine.ts',import.meta.url),'utf8');
 const grouping=engine.indexOf('groupNewsStories(ordered,true)'),scope=engine.indexOf("if(ctx.view==='explore'&&proof.tier!==target)continue;");
 const selection=engine.indexOf('ctx.finite?selectFiniteNewsEdition(eligible,'),balancing=engine.indexOf('planGeographicEdition(prepareAreaQueues(selected.map(');
 const projection=backend.indexOf('filtered=edition.items.filter('),pagination=backend.indexOf('visibleGroups=filtered.slice(');
 const common=backend.indexOf('if(query.geographicHome===true||query.explore===true){'),call=backend.indexOf('plan=buildGeographicEdition(originals,{');
 assert.ok(common>0&&call>common&&projection>call&&pagination>projection,'Home and Explore use the same complete compilation before category projection and pagination');
 assert.ok(grouping>0&&scope>grouping&&selection>scope&&balancing>selection,'both finite NF and browsing rounds receive complete source groups after optional Explore scope');
 assert.match(backend,/selection=query.selection\?\?'browse'/,'omitted selection retains the browsing contract');
 assert.match(engine.slice(scope,selection),/newsCitationKeys\(story\.sources\)/,'reserve every source in the event');
 assert.match(engine.slice(selection,balancing),/newsSelectionIdentity\(story\.primary,story\.storyKey,[^;]+story\.primary\.category\?\?story\.categories\[0\]\?\?null\)/,'reserve the displayed category');
 assert.ok(backend.includes('dlkt-nf-v2-finite-selection-20261216-r30-geo${NEWS_GEOGRAPHIC_GENERATION}'),'server and browser must share the signed order generation');
 assert.doesNotMatch(backend,/sort\(\(a,b\)=>scopePriority\(a\)-scopePriority\(b\)\)/,'complete selection is not replaced with per-page geography sorting');
 assert.match(backend.slice(call,projection),/this\.orders\.set\(key,edition\);return edition;/,'the complete order remains immutable between pages');
});
test('redundant Use my location button is absent in all supported languages',()=>{
 const heading=html.match(/<section id="today-glance"[^>]*>([\s\S]*?)<\/section>/u)?.[1];
 assert.ok(heading,'main utility heading exists');
 assert.doesNotMatch(heading,/glance-locate|Use my location/);
 assert.doesNotMatch(html,/id="glance-locate"/);
 assert.match(html,/id="locate-place"/,'the functional location option remains in the city chooser');
 assert.doesNotMatch(css,/glance-locate/);
 assert.doesNotMatch(glance,/glance-locate|Foloseste locatia mea|Usa la mia posizione/);
 assert.doesNotMatch(source,/glance-locate|Foloseste locatia mea|Usa la mia posizione/);
 assert.match(html,/id="glance-city"/);
});
test('mobile utility controls use explicit rows and display one date with complete city and values',()=>{
 assert.match(theme,/@media\(max-width:760px\)[\s\S]*grid-template-areas:'city' 'date' 'utilities'/);
 assert.match(theme,/#today-glance \.glance-utilities:has\(>button\[hidden\]\)\{grid-template-columns:minmax\(0,1fr\)\}/);
 assert.doesNotMatch(theme,/grid-template-areas:[^;]*actions/,'settings moved out of the context rail');
 assert.match(theme,/#today-glance \.glance-utilities:not\(:has\(>button:not\(\[hidden\]\)\)\)\{display:none\}/);
 assert.match(theme,/#today-glance \.glance-utilities\{[^}]*overflow:visible/);
 assert.match(theme,/#today-glance \.glance-utilities \.text-button\{[^}]*max-width:none[^}]*min-height:44px[^}]*overflow:visible/);
 assert.match(theme,/#today-glance #glance-city-label\{[^}]*white-space:normal;overflow:visible;text-overflow:clip/);
 assert.doesNotMatch(css,/content:attr\(data-compact-date\)/,'the date must not be rendered a second time by generated content');
 assert.match(glance,/weatherQuick\.title\s*=\s*get\('glance-weather-note'\)/);
 assert.match(glance,/forexQuick\.title\s*=\s*get\('glance-forex-note'\)/);
});
