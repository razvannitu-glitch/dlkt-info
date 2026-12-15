import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifiedPreparedReading, assessReading, availableReadingField, assessReadingJourney, readingLocales, readingJourneyOptions, readingEditionEvidence, readingPageIdentity, readingJourneyPageMatches, readingJourneyEntry, observeReadingJourney, selectReadingCity} from '../scripts/qa-reading-language.mjs';
import * as readingDiagnostics from '../scripts/qa-reading-language.mjs';

const native={key:'a',language:'ro',title:'Consiliul local din București va aproba luni bugetul pentru școlile din oraș',summary:'Primăria București a publicat astăzi programul lucrărilor pentru ședința de luni, la care sunt așteptați reprezentanții tuturor școlilor.',sources:['https://example.org/a']};
const foreign={key:'b',language:'en',title:'The meeting opens on Monday',summary:null,sources:['https://example.org/b']};
const card=(record,lang,changes={})=>({key:record.key,title:{text:record.title,lang},titleLang:lang,
  summary:record.summary?{text:record.summary,lang}:null,sources:record.sources,...changes});

test('the full natural page is the denominator even if the UI relabels the foreign title as Romanian',()=>{
  const report=assessReading('ro',[native,foreign],{locale:'ro',cards:[card(native,'ro'),card(foreign,'ro')]});
  assert.equal(report.pass,false);
  assert.deepEqual([report.total,report.title,report.summary,report.complete],[2,1,1,1]);
  assert.equal(report.rows[1].title,'foreign-original');
  assert.equal(report.rows[1].summary,'missing');
  const mislabeled={...native,title:'The minister held a press conference about the upcoming elections',
    summary:'Reporters asked the minister about legislation currently under consideration in Parliament.'};
  const wrong=assessReading('ro',[mislabeled],{locale:'ro',cards:[card(mislabeled,'ro')]});
  assert.equal(wrong.pass,false);assert.equal(wrong.rows[0].title,'source-language-unconfirmed');assert.equal(wrong.summary,0);
  assert.equal(assessReading('ro',[native],{locale:'ro',cards:[card(native,'ro')]},42).pass,false);
  const omitted=assessReading('ro',[native,foreign],{locale:'ro',cards:[card(native,'ro')]});
  assert.equal(omitted.total,2);assert.equal(omitted.sameOrder,false);assert.equal(omitted.pass,false);
});

test('only the exact reviewed fields, revision, credit and original source link pass in the target language',()=>{
  const brief={revision:'rev1',title:'La reunion commence lundi',summary:'Les elus se reuniront a la mairie.',credit:'Synthese DLKT'};
  const expected={...foreign,brief};
  const reviewed=card({...foreign,...brief},'fr',{reviewed:brief.revision,credit:brief.credit});
  const assess=(row,record=expected)=>assessReading('fr',[record],{locale:'fr',cards:[row]});
  assert.equal(assess(reviewed).pass,true);
  for(const change of [{credit:''},{reviewed:'old-rev'},{sources:[]},{titleLang:'en'},
    {summary:{text:brief.title,lang:'fr'}},{summary:{text:'Traduction indisponible',lang:'fr'}}]){
    assert.equal(assess({...reviewed,...change}).pass,false);
  }
  assert.equal(assess(card({...foreign,title:'La traduction'},'fr-x-mtfrom-en')).pass,false);
  assert.equal(assess(card(native,'fr'),{...native,language:null}).rows[0].title,'unknown-source-language');
});

test('the round trip requires same edition, order, source membership and complete coverage in all three states',()=>{
  const stage={locale:'ro',epoch:'1',revision:2,context:'A',editionEvidence:'snapshot',identity:'B',pass:true};
  const alternate={...stage,locale:'fr'};
  assert.equal(assessReadingJourney([stage,alternate,stage]).pass,true);
  assert.equal(assessReadingJourney([stage,stage,stage]).pass,false);
  for(const change of [{epoch:'2'},{revision:4},{identity:'C'},{context:'D'},{pass:false}])
    assert.equal(assessReadingJourney([stage,{...alternate,...change},stage]).pass,false);
  assert.equal(assessReadingJourney([]).pass,false);
  assert.deepEqual(readingLocales(['ro','fr']),['ro','fr','ro']);
  const all=readingLocales(['all']);
  assert.equal(new Set(all).size,30); assert.equal(all.length,31);
  assert.equal(assessReadingJourney(all.map(locale=>({...stage,locale}))).pass,true);
  assert.equal(assessReadingJourney([stage,alternate,{...stage,locale:'it',pass:false},stage]).pass,false);
  for(const invalid of [[],['ro'],['ro','ro'],['ro','made-up'],['ro','fr','ro']])
    assert.throws(()=>readingLocales(invalid));
});


test('the mobile reader picks the catalog city by ID and admits only its explicit edition', async () => {
  const {publicCity} = await import('../scripts/qa-public-city.mjs');
  const tokyo = {id:'1850147',name:'Tokyo',countryCode:'JP',country:'Japan',region:'Tokyo',lat:35.6895,lon:139.69171,timezone:'Asia/Tokyo'};
  const catalogCity = await publicCity(tokyo.id, async path => {
    assert.equal(path,'/api/places?id=1850147');
    return {cities:[tokyo]};
  });
  await assert.rejects(publicCity('1850147', async () => ({cities:[]})),/PUBLIC_CITY_UNKNOWN/);
  await assert.rejects(publicCity('1850147', async () => ({cities:[{...tokyo,id:'1'}]})),/PUBLIC_CITY_UNKNOWN/);
  await assert.rejects(publicCity('1?x', () => assert.fail()),/PUBLIC_CITY_ID/);
  const args = ['--reading-languages','ja','en'];
  const options = {cityId:tokyo.id,locales:['ja','en','ja']};
  assert.deepEqual(readingJourneyOptions(['--city',tokyo.id,...args]), options);
  assert.deepEqual(readingJourneyOptions([...args,'--city',tokyo.id]), options);
  assert.deepEqual(readingJourneyOptions(args),{...options,cityId:'rotating'});
  assert.deepEqual(readingJourneyOptions(['--city','683506',...args]),{...options,cityId:'683506'});
  for (const invalid of [[...args,'--city'],['--city',tokyo.id],['--city','bad',...args],['--city',tokyo.id,...args,'--city',tokyo.id]])
    assert.throws(() => readingJourneyOptions(invalid));
  const calls = [], selected = [];
  const query = {focus() { doc.activeElement = query; }, select() {}};
  const dialog = {open:false};
  const controls = {'place-query':query, 'place-dialog':dialog, 'glance-city':{
    getClientRects:() => [{}], click() { dialog.open = true; },
  }};
  const doc = {activeElement:null, querySelector:() => ({}), getElementById:id => controls[id],
    querySelectorAll:() => ['683506',tokyo.id].map(id => ({dataset:{cityId:id},click:() => selected.push(id)}))};
  await selectReadingCity(async (method, data) => {
    calls.push([method,data]);
    if (method === 'Runtime.evaluate') return {result:{objectId:'document'}};
    if (method === 'Runtime.callFunctionOn') {
      const choose = runInNewContext('(' + data.functionDeclaration + ')');
      return {result:{value:choose.call(doc, data.arguments[0].value)}};
    }
  }, async (_,expression) => runInNewContext(expression,{document:doc}), () => assert.fail(), catalogCity);
  assert.deepEqual(selected,[tokyo.id]);
  assert.equal(doc.activeElement,query);
  assert.deepEqual(calls[0],['Input.insertText',{text:tokyo.name}]);
  assert.equal(calls[2][1].arguments[0].value,tokyo.id);
  assert.equal(calls[2][1].functionDeclaration.includes(tokyo.name),false);
  const page = {cityId:tokyo.id,countryCode:'JP',cityConfirmed:true,language:'ja',sourceScope:'all',filter:'all',period:'recent'};
  assert.equal(readingJourneyPageMatches(page,'ja',tokyo),true);
  for(const change of [{cityId:'683506'},{cityConfirmed:false},{countryCode:'US'},{neighborhood:'Shibuya'},{language:'en'},{selection:'nf'}])
    assert.equal(readingJourneyPageMatches({...page,...change},'ja',tokyo),false);
});


test('one UTC edition per day covers every catalog ID without repeats and interleaves countries', async () => {
  const {cityJson} = await import('../source/src/local/city-data.ts');
  const {rotatingCityId} = await import('../scripts/qa-city-rotation.mjs');
  const rows = JSON.parse(cityJson).rows;
  const countries = new Map(rows.map(([id, , code]) => [id,code]));
  const start = Date.UTC(2026,11,8), day = 86_400_000;
  const workflow=readFileSync(new URL('../.github/workflows/dlkt-live-reader-qa.yml',import.meta.url),'utf8');
  const input=workflow.match(/^ {6}city:\n((?: {8}[^\n]+\n)+)/m)?.[1];
  assert.match(input??'',/^ {8}default: 'rotating'$/m,'manual dispatch uses the daily city unless an ID is supplied');
  const cycle = rows.map((_,index) => rotatingCityId(start + index * day));
  assert.deepEqual(new Set(cycle),new Set(countries.keys()));
  assert.equal(cycle.length,new Set(cycle).size);
  assert.equal(rotatingCityId(start + rows.length * day),cycle[0]);
  assert.equal(rotatingCityId(start - 1),cycle.at(-1));
  assert.equal(rotatingCityId(start + day - 1),cycle[0]);
  assert.equal(rotatingCityId(start + day),cycle[1]);
  const countryCodes = cycle.map(id => countries.get(id));
  const allCountries = new Set(countryCodes);
  assert.equal(new Set(countryCodes.slice(0,allCountries.size)).size,allCountries.size);
  assert.ok(countryCodes.every((code,i) => code !== countryCodes[(i+1)%countryCodes.length]));
  assert.deepEqual(readingJourneyOptions(['--reading-languages','ja','en','--city','rotating']),
    {cityId:'rotating',locales:['ja','en','ja']});
});


test('a changing denominator invalidates the sampled edition while changed sources on stable totals fail identity checks', () => {
  const page = {total:982,filteredTotal:982,articleTotal:984,coverage:{local:0,national:0,international:982},counts:{other:504}};
  const stage = {epoch:'10008',revision:9486,context:'same city',locale:'es',identity:'ordered events and source URLs',pass:true,
    editionEvidence:readingEditionEvidence(page)};
  const compare = changes => assessReadingJourney([stage,{...stage,locale:'en',...changes},stage]);
  for (const changed of [readingEditionEvidence({...page,total:977,filteredTotal:977}),undefined]) {
    const result = compare({editionEvidence:changed});
    assert.equal(result.status,'READING_EDITION_CHANGED');
    assert.equal(result.pass,false);
  }
  const same = readingEditionEvidence({...page,coverage:{international:982,local:0,national:0}});
  assert.equal(same,stage.editionEvidence);
  assert.equal(compare({editionEvidence:same,identity:'changed event, source or order'}).status,'READING_IDENTITIES_CHANGED');
});

test('confirmed native wording on a foreign or unknown publisher edition is assessed per visible field',()=>{
  for (const language of [null,'en']) {
    const record={...native,language};
    assert.equal(availableReadingField(record,'title','ro'),'source');
    assert.equal(assessReading('ro',[record],{locale:'ro',cards:[card(record,'ro')]}).pass,true);
    assert.equal(assessReading('ro',[record],{locale:'ro',cards:[card(record,'en')]}).pass,false);
  }
});

test('a publisher translation requires both marked fields and the exact visible publisher and licence links',()=>{
  const publisherReading={locale:'ro',title:native.title,summary:native.summary,url:'https://ec.europa.eu/commission/presscorner/detail/ro/ip_26_19',
    licenseUrl:'https://creativecommons.org/licenses/by/4.0/',credit:'European Commission'};
  const expected={...foreign,publisherReading};
  const publisher={url:publisherReading.url,licenseUrl:publisherReading.licenseUrl,credit:publisherReading.credit,title:true,summary:true};
  const row=card({...foreign,...publisherReading},'ro',{publisher});
  const assess=(state)=>assessReading('ro',[expected],{locale:'ro',cards:[state]});
  assert.equal(availableReadingField(expected,'summary','ro'),'publisher');
  assert.equal(assess(row).pass,true);
  for(const change of [{url:foreign.sources[0]},{licenseUrl:''},{credit:'DLKT'},{title:false},{summary:false}])
    assert.equal(assess({...row,publisher:{...publisher,...change}}).pass,false);
  for(const change of [{titleLang:'en'},{summary:{text:foreign.title,lang:'ro'}},{sources:[]},{publisher:null}])
    assert.equal(assess({...row,...change}).pass,false);
});

test('changing geographic rounds with unchanged totals invalidates the edition across languages', () => {
  const total = {local:2,national:2,international:0};
  const page = {total:4, filteredTotal:4, articleTotal:4, counts:{other:4}, coverage:total,
    geographicPackages:{local:[2],national:[2],international:[]}};
  const stage = {locale:'ro',epoch:'21',revision:1,context:'fixed',identity:'same four items',pass:true,
    editionEvidence:readingEditionEvidence(page)};
  const journey = packages => assessReadingJourney([stage, {...stage,locale:'en',
    editionEvidence:readingEditionEvidence({...page,geographicPackages:packages})}, stage]);
  assert.equal(journey({international:[],national:[2],local:[2]}).pass,true);
  const changed = journey({local:[1,1],national:[1,1],international:[]});
  assert.equal(changed.pass,false);
  assert.equal(changed.status,'READING_EDITION_CHANGED');
});

test('cross-language identity binds event, category and original revisions but permits presentation changes', () => {
  const source = id => ({kind:'global',card:{id,sourceUrl:'https://www.dw.com/en/article-'+id,
    contentHash:'revision-'+id,topic:'science',publisher:'DW'}});
  const [primary,second,third,fourth] = ['a','b','c','d'].map(source);
  const categories = ['04000000','07000000'];
  const item = {...primary,key:'article:a',category:categories[0],story:{key:'story:event',
    basis:'shared-event',categories,sourceTotal:3,related:[second,third],nextSourcesCursor:null}};
  const stage = (record,locale) => ({epoch:'21',revision:1,context:'same',editionEvidence:'sample',locale,
    pass:true,total:1,expectedSampleSize:1,complete:1,sameOrder:true,rows:[{sourcesMatch:true}],...readingPageIdentity({items:[record]})});
  const compare = (original,other) => assessReadingJourney([stage(original,'ro'),stage(other,'en'),stage(original,'ro')]);
  const updated = {...second,card:{...second.card,contentHash:'updated'}};
  const withStory = (change,base=item) => ({...base,story:{...base.story,...change}});
  const translated = withStory({related:[third,second],nativeReading:{locale:'en',sourceId:'c'},categories:[...categories].reverse()});
  assert.equal(compare(item,translated).pass,true);
  for (const change of [{...item,category:categories[1]},withStory({key:'story:other'}),
    withStory({categories:[categories[0]]}),withStory({related:[updated,third]}),withStory({related:[second,fourth]}),
    withStory({related:[{...second,card:{...second.card,topic:'health'}},third]})]) {
    const result = compare(item,change);
    assert.equal(result.pass,false);
    assert.equal(result.status,'READING_IDENTITIES_CHANGED');
  }

  const partial = withStory({sourceTotal:5,nextSourcesCursor:'signed-ro'});
  const reordered = withStory({nextSourcesCursor:'signed-en',related:[third,second]},partial);
  assert.equal(stage(partial,'ro').partialSourceGroups,1);
  assert.equal(compare(partial,reordered).pass,true);
  assert.equal(compare(partial,withStory({related:[updated,third]},partial)).status,'READING_IDENTITIES_CHANGED');
  const differentPreview = compare(partial,withStory({related:[second,fourth]},partial));
  assert.equal(differentPreview.pass,false);
  assert.equal(differentPreview.status,'READING_SOURCE_PREVIEW_INCONCLUSIVE');
  const shortened = withStory({related:[second],nextSourcesCursor:'byte-limited'},item);
  for (const [one,other] of [[item,shortened],[shortened,item]]) {
    assert.equal(compare(one,other).status,'READING_SOURCE_PREVIEW_INCONCLUSIVE');
  }
  const outside = withStory({related:[fourth],nextSourcesCursor:'byte-limited'},item);
  assert.equal(compare(item,outside).status,'READING_IDENTITIES_CHANGED');
  assert.equal(compare(outside,item).status,'READING_IDENTITIES_CHANGED');
  const contradicting = withStory({related:[updated,fourth]},partial);
  assert.equal(compare(partial,contradicting).status,'READING_IDENTITIES_CHANGED');
});

test('a failed identity or incomplete sample cannot also return a passing journey', () => {
  const first = {locale:'ro',epoch:'21',revision:1,context:'same',editionEvidence:'sample',identity:'story',
    total:1,expectedSampleSize:1,pass:true,sameOrder:true};
  for (const [stage,reason] of [
    [{sameOrder:false}, 'READING_IDENTITIES_CHANGED'],
    [{rows:[{sourcesMatch:false}]}, 'READING_IDENTITIES_CHANGED'],
    [{total:0}, 'READING_SAMPLE_INCOMPLETE'],
  ]) {
    const result = assessReadingJourney([first,{...first,locale:'en',...stage},first]);
    assert.equal(result.status,reason);
    assert.equal(result.pass,false);
  }
});

test('editorial worklist separates unavailable original material from a language gap without emitting publisher wording',()=>{
 const {readingPreparationInput}=readingDiagnostics;
 const page={language:'ro',countryCode:'RO',epoch:'21'};
 const item={kind:'global',key:'article:'+'a'.repeat(24),card:{kind:'publication',dateLabel:'Published',id:'a'.repeat(24),contentHash:'b'.repeat(64),sourceIds:['ecb-news'],
   sourceUrl:'https://www.ecb.europa.eu/example',publisher:'ECB',title:'The council will discuss transport plans on Monday',summary:'The council published the meeting agenda and invited local representatives.'}};
 const complete=readingPreparationInput(item,page,'ro');
 assert.equal(complete.sourceStatus,'complete-input');
 assert.deepEqual(complete.sourceFields,{title:true,summary:true,distinctSummary:true});
 assert.equal(complete.inputCodepoints,[...item.card.title].length+[...item.card.summary].length);
 assert.equal(complete.articlePolicy,null);
 assert.equal(complete.originalRevision,item.card.contentHash);
 assert.ok(!JSON.stringify(complete).includes(item.card.title)&&!JSON.stringify(complete).includes(item.card.summary));
 for(const [change,status] of [
  [{summary:undefined},'source-summary-missing'],
  [{summary:'  '+item.card.title+'  '},'summary-repeats-title'],
  [{title:''},'source-title-missing'],
  [{dateLabel:'Observed'},'translation-reference-unavailable']
 ]){
  const result=readingPreparationInput({...item,card:{...item.card,...change}},page,'ro');
  assert.equal(result.sourceStatus,status);assert.equal(result.inputCodepoints,null);
 }
 const marked=readingPreparationInput({...item,card:{...item.card,sourceIds:['360-news'],version:'360info-article-text-v1:example'}},page,'ro');
 assert.equal(marked.originalId,item.card.id);
 assert.equal(marked.articlePolicy,'360info-article-text-v1');
 assert.equal(marked.inputCodepoints,complete.inputCodepoints);
 assert.equal(Object.keys(marked).some(key=>/approved|granted|billing/i.test(key)),false);
});

test('read-only prepared delivery binds exact API evidence and independently checks visible translated fields',async()=>{
 const {newsTranslationContext}=await import('../source/public/news-page-contracts.js');
 const {EDITORIAL_TRANSLATION_VERSION,EDITORIAL_TRANSLATION_PROVIDER}=await import('../source/public/editorial-translation-contracts.js');
 const at=Date.parse('2026-12-12T12:00:00.000Z'),contentHash='b'.repeat(64);
 const item={kind:'global',key:'article:'+ 'a'.repeat(24),card:{kind:'publication',dateLabel:'Published',id:'a'.repeat(24),contentHash,sourceIds:['ecb-news'],sourceUrl:'https://www.ecb.europa.eu/example',publisher:'ECB',title:'The council will discuss transport plans on Monday',summary:'The council has published the agenda for the next meeting and invited local representatives.',observedAt:new Date(at-1000).toISOString()}};
 const page={language:'ro',countryCode:'RO',epoch:'21',generatedAt:new Date(at-2000).toISOString(),expiresAt:new Date(at+120000).toISOString()};
 const context=newsTranslationContext(item,'21','ro');assert.ok(context);
 const reading={version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'c'.repeat(64),expiresAt:new Date(at+60000).toISOString(),provider:EDITORIAL_TRANSLATION_PROVIDER,
  fields:{title:native.title,summary:native.summary},outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}};
 const receipt={contentHash,reading},record={...item,preparedTranslation:receipt};
 const prepared=verifiedPreparedReading(record,page,at);assert.ok(prepared);
 const expected={...foreign,key:item.key,title:item.card.title,summary:item.card.summary,sources:[item.card.sourceUrl],prepared};
 const row=card({...expected,...reading.fields},'ro-x-mtfrom-en',{machine:{status:'ready',fields:'translated',title:'translated',summary:'translated',attribution:true}});
 const assess=(candidate=row,when=at)=>assessReading('ro',[expected],{locale:'ro',cards:[candidate]},1,when);
 assert.equal(availableReadingField(expected,'summary','ro',at),'prepared');
 assert.equal(assess().pass,true);
 for(const change of [{titleLang:'ro'},{sources:[]},{machine:{...row.machine,attribution:false}},{machine:{...row.machine,status:'loading'}},{summary:{text:'The meeting will take place on Monday.',lang:'ro-x-mtfrom-en'}}])assert.equal(assess({...row,...change}).pass,false);
 assert.equal(assess(row,at+60000).pass,false);
 for(const change of [{contentHash:'d'.repeat(64)},{reading:{...reading,query:{...reading.query,epoch:'22'}}},{reading:{...reading,query:{...reading.query,targetLanguage:'fr'}}},{reading:{...reading,expiresAt:new Date(at-1).toISOString()}},{reading:{...reading,fields:{...reading.fields,summary:item.card.summary}}},{reading:{...reading,fields:{...reading.fields,summary:reading.fields.title}}},{reading:{...reading,expiresAt:new Date(at+180000).toISOString()}}])assert.equal(verifiedPreparedReading({...item,preparedTranslation:{...receipt,...change}},page,at),null);
 assert.equal(verifiedPreparedReading(record,{...page,epoch:'22'},at),null);
 assert.equal(verifiedPreparedReading({...record,card:{...record.card,contentHash:'e'.repeat(64)}},page,at),null);
});

test('a language journey reuses only the exact live page with unchanged controls and visible event sources',()=>{
 const at=Date.now(),city={id:'1850147',countryCode:'JP'};
 const page={language:'ja',cityId:city.id,countryCode:city.countryCode,cityConfirmed:true,sourceScope:'all',filter:'all',period:'recent',
  expiresAt:new Date(at+60000).toISOString(),items:[{key:'a',kind:'global',card:{sourceUrl:'https://example.org/a'}}]};
 const entry={readingPage:page,status:200,error:null,canceled:false,query:{lang:'ja'}};
 const retained={entry,pageDigest:createHash('sha256').update(JSON.stringify(page)).digest('hex')};
 const snapshot={locale:'en',busy:'false',context:{selection:'browse',sourceScope:'all',filter:'all',period:'recent'},cards:[{key:'a',sources:['https://example.org/a']}]};
 const choose=(entries=[],state=snapshot,previous=retained,where=city,when=at)=>readingJourneyEntry(entries,previous,'en',where,state,false,when);
 assert.equal(choose(),entry);assert.equal(page.language,'ja');
 for(const requests of [[{query:{},status:503}],[{query:{},canceled:true}],[{query:{cursor:'active'},status:200,readingPage:page}]])assert.equal(choose(requests),null);
 for(const change of [{locale:'ja'},{busy:'true'},{cards:[]},{cards:[{key:'different',sources:['https://example.org/a']}]},
  {cards:[{key:'a',sources:['https://example.org/other']}]}])assert.equal(choose([],{...snapshot,...change}),null);
 for(const change of [{selection:'nf'},{sourceScope:'edition'},{filter:'science'},{period:'today'}])assert.equal(choose([],{...snapshot,context:{...snapshot.context,...change}}),null);
 assert.equal(choose([],snapshot,null),null);
 assert.equal(choose([],snapshot,retained,{...city,id:'683506'}),null);
 assert.equal(choose([],snapshot,retained,city,at+60000),null);
 assert.equal(choose([],snapshot,{...retained,pageDigest:'different'}),null);
 const fresh={...entry,query:{lang:'en'},readingPage:{...page,language:'en'}};
 assert.equal(choose([fresh]),fresh);assert.equal(choose([{...fresh,error:'rejected response'}]),null);
 const daily={...page,selection:'nf',period:'today',day:{date:'2026-12-14',timeZone:'Asia/Tokyo'}};
 const dailyEntry={...entry,readingPage:daily},dailyRetained={entry:dailyEntry,pageDigest:createHash('sha256').update(JSON.stringify(daily)).digest('hex')};
 const dailySnapshot={...snapshot,context:{...snapshot.context,selection:'nf',period:'today',day:'2026-12-14',timeZone:'Asia/Tokyo'}};
 assert.equal(readingJourneyEntry([],dailyRetained,'en',city,dailySnapshot,true,at),dailyEntry);
 for(const change of [{day:'2026-12-15'},{timeZone:'UTC'}])assert.equal(readingJourneyEntry([],dailyRetained,'en',city,{...dailySnapshot,context:{...dailySnapshot.context,...change}},true,at),null);
});

test('the real journey observer measures RO to EN to RO over one captured page and each selected-language catalog',async()=>{
 const {reviewedEvidenceDigest}=await import('../source/public/reviewed-event-briefs.js');
 const {newsroomRevisionPayload}=await import('../source/public/newsroom-readings.js');
 const date=new Date().toISOString(),url='https://www.dw.com/en/controlled-journey/a-12345678',id='d'.repeat(24);
 const item={key:'article:'+id,kind:'global',card:{id,identity:url,sourceUrl:url,sourceIds:['news-unclassified'],publisher:'DW',date,observedAt:date,
  contentHash:'d'.repeat(64),title:'The meeting opens on Monday',summary:'Local representatives will meet at the city hall to discuss the next investment programme.'}};
 const evidenceSha256=await reviewedEvidenceDigest([item]);
 const copy={ro:{title:native.title,summary:native.summary},en:{title:'The local council approved a new public transport plan after a lengthy public debate.',
  summary:'Residents will receive additional public transport services under the new investment programme, which the council published on Monday.'}};
 const rows=Object.fromEntries(Object.entries(copy).map(([locale,fields])=>{
  const row={key:item.key,url,...fields,evidenceSha256,evidence:[{url,note:'Controlled synthetic evidence for this observer regression.'}]};
  return [locale,{...row,revision:locale+'-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)}];
 }));
 const city={id:'683506',countryCode:'RO',name:'Bucharest'};
 const page={items:[{...item,editorialReading:{locale:'ro',row:rows.ro}}],language:'ro',cityId:city.id,countryCode:city.countryCode,cityConfirmed:true,
  sourceScope:'all',filter:'all',period:'recent',epoch:'1',revision:1,generatedAt:date,expiresAt:new Date(Date.now()+60000).toISOString(),total:1,filteredTotal:1,articleTotal:1};
 const entry={readingPage:page,status:200,error:null,canceled:false,query:{lang:'ro',readingFields:'2'}};
 const original=JSON.stringify(page);
 async function journey({extraRequests=[],missingCatalog=false,changedSource=false,readingFields='2'}={}){
  let batch=0,locale='ro';const exports=[];
  return {exports,result:await observeReadingJourney({origin:'https://reader.example',city,locales:['ro','en','ro'],
   traffic:{next(){return ++batch;},settle:async()=>{},entries:current=>current===1?[{...entry,query:{...entry.query,readingFields}}]:extraRequests,
    readings:(_current,readingLocale)=>readingLocale==='en'&&!missingCatalog?{status:200,error:null,catalog:{version:1,locale:'en',rows:[rows.en]}}:undefined},
   cdp:async method=>method==='Runtime.evaluate'?{result:{objectId:'document'}}:method==='Runtime.callFunctionOn'?{result:{value:true}}:{},
   evaluate:async(_cdp,expression)=>{
    if(expression.includes('function readVisibleNews'))return {locale,busy:'false',newsroom:'ready',context:{selection:'browse',sourceScope:'all',filter:'all',period:'recent'},
     cards:[{key:item.key,title:{text:rows[locale].title,lang:locale},titleLang:locale,summary:{text:rows[locale].summary,lang:locale},
      credit:'DLKT · DW',reviewed:rows[locale].revision,sources:[locale==='en'&&changedSource?'https://example.org/changed':url]}]};
    const changed=/picker\.value=("[^"]+")/u.exec(expression);if(changed)locale=JSON.parse(changed[1]);return true;
   },pause:async()=>{throw Error('Reader evidence did not match in the controlled observer');},saveStage:async(observed,queue)=>exports.push({transport:observed.language,locale:queue.locale})})};
 }
 const accepted=await journey({readingFields:'3'});assert.equal(accepted.result.pass,true,JSON.stringify(accepted.result));
 const compatible=await journey();assert.equal(compatible.result.pass,true,'readingFields2 remains measurable');
 assert.deepEqual(accepted.result.stages.map(stage=>[stage.locale,stage.transportLocale,stage.retainedTransport]),[['ro','ro',false],['en','ro',true],['ro','ro',true]]);
 assert.deepEqual(accepted.exports,[{transport:'ro',locale:'ro'},{transport:'ro',locale:'en'},{transport:'ro',locale:'ro'}]);
 for(const fault of [{missingCatalog:true},{changedSource:true},{extraRequests:[{query:{},status:503,error:'failed new request'}]}]){
  for(const readingFields of ['2','3']){
   const rejected=await journey({...fault,readingFields});assert.equal(rejected.result.pass,false);assert.equal(rejected.result.status,'READING_NOT_MEASURED');
  }
 }
 assert.equal(JSON.stringify(page),original);
});

const REJECTION_OBSERVED_AT=Date.parse('2026-12-15T12:00:00.000Z');
function unmatchedJourneyFixture() {
  const city={id:'683506',countryCode:'RO',name:'Bucharest'};
  const key='article:'+'a'.repeat(24),sourceUrl='https://example.org/public-original';
  const page={language:'ro',cityId:city.id,countryCode:city.countryCode,cityConfirmed:true,
    sourceScope:'all',filter:'all',period:'recent',expiresAt:new Date(REJECTION_OBSERVED_AT+60000).toISOString(),
    items:[{key,kind:'global',card:{sourceUrl}}]};
  const entry={readingPage:page,status:200,error:null,canceled:false,
    query:{lang:'ro',city:city.id,country:city.countryCode,readingFields:'3'},
    dispatchedAt:REJECTION_OBSERVED_AT-9000,responseAt:REJECTION_OBSERVED_AT-1000,completedAt:REJECTION_OBSERVED_AT-990};
  const snapshot={locale:'ro',busy:'false',newsroom:'ready',
    context:{selection:'browse',sourceScope:'all',filter:'all',period:'recent'},cards:[{key,sources:[sourceUrl]}]};
  return {city,page,entry,snapshot};
}
async function observeUnmatchedJourney(t,{city,entries,snapshot}) {
  t.mock.timers.enable({apis:['Date'],now:REJECTION_OBSERVED_AT});
  const pauses=[];let samples=0,saved=0;
  const result=await observeReadingJourney({origin:'https://reader.example',city,locales:['ro','en','ro'],
    traffic:{next:()=>1,settle:async()=>{},entries:()=>entries,readings:()=>undefined},
    cdp:async method=>method==='Runtime.evaluate'?{result:{objectId:'document'}}:
      method==='Runtime.callFunctionOn'?{result:{value:true}}:{},
    evaluate:async(_cdp,expression)=>{
      if(expression.includes('function readVisibleNews')){samples++;return snapshot;}
      return true;
    },
    pause:async delay=>{pauses.push(delay);t.mock.timers.tick(delay);},
    saveStage:async()=>{saved++;},
  });
  assert.equal(Date.now()-REJECTION_OBSERVED_AT,18_000,'diagnostics cannot extend the established measurement deadline');
  assert.equal(samples,180);assert.equal(pauses.length,180);assert.ok(pauses.every(delay=>delay===100));
  assert.equal(saved,0,'an unmatched page cannot become an exported measured stage');
  assert.equal(result.status,'READING_NOT_MEASURED');assert.equal(result.pass,false);
  assert.equal(result.error,'READING_PUBLIC_PAGE_AND_DOM_NOT_MATCHED_ro');
  assert.equal(result.unmeasuredLocale,'ro');assert.deepEqual(result.stages,[]);
  assert.ok(result.rejection,'an actual unmatched observation must retain its final polling witness');
  assert.equal(result.rejection.elapsedMs,18_000);
  return result;
}

test('a real unsuccessful journey retains the observed 503 public code and request witness at the unchanged 18s deadline',async t=>{
  const fixture=unmatchedJourneyFixture(),requestId='sfo1::fra1::fixture-1797336000000-public';
  const entry={...fixture.entry,status:503,readingPage:null,transientFailure:'NEWS_CORPUS_UNAVAILABLE',
    responseMetadata:{vercelRequestId:requestId,retryAfterSeconds:30}};
  const before=JSON.stringify(entry);
  const result=await observeUnmatchedJourney(t,{...fixture,entries:[entry]});
  const witness=result.rejection;
  assert.equal(witness.reason,'http-failure');
  assert.deepEqual(witness.mismatchFields,[]);
  assert.deepEqual(witness.expected,{locale:'ro',cityId:'683506',countryCode:'RO'});
  assert.deepEqual(witness.dom,{locale:'ro',busy:'false',cardCount:1});
  assert.deepEqual(witness.candidate,{kind:'request',status:503,canceled:false,errorCode:null,
    publicErrorCode:'NEWS_CORPUS_UNAVAILABLE',request:{locale:'ro',cityId:'683506',countryCode:'RO',hasCursor:false},
    page:null,requestId,dispatchedAt:entry.dispatchedAt,responseAt:entry.responseAt,completedAt:entry.completedAt});
  assert.equal(witness.firstDifference,null);assert.equal(JSON.stringify(entry),before);
});

test('a real 200 page with a different visible event remains unmeasured with a DOM witness and no invented HTTP failure',async t=>{
  const fixture=unmatchedJourneyFixture(),observedKey='article:'+'b'.repeat(24);
  const snapshot={...fixture.snapshot,cards:[{...fixture.snapshot.cards[0],key:observedKey}]};
  const result=await observeUnmatchedJourney(t,{...fixture,entries:[fixture.entry],snapshot});
  const witness=result.rejection;
  assert.equal(witness.reason,'card-order-mismatch');
  assert.deepEqual(witness.mismatchFields,[]);
  assert.equal(witness.candidate.status,200);assert.equal(witness.candidate.errorCode,null);
  assert.equal(witness.candidate.publicErrorCode,null);assert.equal(witness.candidate.requestId,null);
  assert.deepEqual(witness.candidate.page,{locale:'ro',cityId:'683506',countryCode:'RO',itemCount:1});
  assert.deepEqual(witness.firstDifference,{index:0,expectedKey:fixture.page.items[0].key,observedKey});
  assert.equal(JSON.stringify(result).includes('NEWS_CORPUS_UNAVAILABLE'),false);
});

test('a journey without a captured page records no-candidate without fabricating a request or status',async t=>{
  const fixture=unmatchedJourneyFixture();
  const result=await observeUnmatchedJourney(t,{...fixture,entries:[]});
  assert.equal(result.rejection.reason,'no-candidate');
  assert.equal(result.rejection.candidate,null);assert.equal(result.rejection.firstDifference,null);
  assert.equal(JSON.stringify(result).includes('NEWS_CORPUS_UNAVAILABLE'),false);
});

test('a failed transport before headers remains distinct from a pending request without inventing an HTTP status',async t=>{
  const fixture=unmatchedJourneyFixture(),failedAt=REJECTION_OBSERVED_AT-1000;
  const entry={...fixture.entry,status:null,readingPage:null,responseAt:null,completedAt:null,
    error:'LIVE_BROWSE_TRANSPORT_FAILED',failedAt};
  const result=await observeUnmatchedJourney(t,{...fixture,entries:[entry]});
  const witness=result.rejection;
  assert.equal(witness.reason,'transport-failure');
  assert.equal(witness.candidate.errorCode,'LIVE_BROWSE_TRANSPORT_FAILED');
  assert.equal(witness.candidate.status,null);assert.equal(witness.candidate.publicErrorCode,null);
  assert.equal(witness.candidate.responseAt,null);assert.equal(witness.candidate.completedAt,null);
  assert.equal(witness.observation.requests[0].failedAt,failedAt);
  assert.equal(witness.observation.recovery.extension,null);
});

test('a captured request still awaiting a response keeps null status and timestamps instead of inventing an HTTP error',async t=>{
  const fixture=unmatchedJourneyFixture();
  const entry={...fixture.entry,status:null,readingPage:null,responseAt:null,completedAt:null};
  const result=await observeUnmatchedJourney(t,{...fixture,entries:[entry]});
  const witness=result.rejection;
  assert.equal(witness.reason,'request-pending');
  assert.equal(witness.candidate.status,null);assert.equal(witness.candidate.errorCode,null);
  assert.equal(witness.candidate.publicErrorCode,null);assert.equal(witness.candidate.requestId,null);
  assert.equal(witness.candidate.responseAt,null);assert.equal(witness.candidate.completedAt,null);
  assert.equal(witness.firstDifference,null);
});

test('a rejected page context identifies failed closed predicates without exporting their raw values',async t=>{
  const fixture=unmatchedJourneyFixture(),privateMarker='PRIVATE_OBSERVER_TEST_SECRET';
  const entry={...fixture.entry,readingPage:{...fixture.page,cityConfirmed:false,selection:privateMarker}};
  const result=await observeUnmatchedJourney(t,{...fixture,entries:[entry]});
  const witness=result.rejection;
  assert.equal(witness.reason,'page-context-mismatch');
  assert.deepEqual(witness.mismatchFields,['cityConfirmed','selection']);
  assert.equal(witness.candidate.status,200);assert.equal(witness.candidate.publicErrorCode,null);
  assert.deepEqual(witness.candidate.page,{locale:'ro',cityId:'683506',countryCode:'RO',itemCount:1});
  assert.equal(witness.firstDifference,null);assert.equal(JSON.stringify(result).includes(privateMarker),false);
});

test('a rejected journey exports only closed public witness fields and excludes raw errors, URLs, signed cursors and article text',async t=>{
  const fixture=unmatchedJourneyFixture(),privateMarker='PRIVATE_OBSERVER_TEST_SECRET';
  const privateUrl='https://private.example/path?token='+privateMarker;
  const entry={...fixture.entry,error:'upstream raw body '+privateMarker,transientFailure:'UNREVIEWED_'+privateMarker,
    requestUrl:privateUrl,headers:{authorization:privateMarker},responseBody:{secret:privateMarker},
    query:{lang:'ro?'+privateMarker,city:'683506-'+privateMarker,country:'RO-'+privateMarker,privateInput:privateMarker},
    readingPage:{...fixture.page,language:privateMarker,cityId:privateMarker,countryCode:privateMarker,
      items:[{key:'article:'+privateMarker,card:{sourceUrl:privateUrl,title:privateMarker,summary:privateMarker}}]},
    responseMetadata:{vercelRequestId:'sfo1::request?token='+privateMarker,authorization:privateMarker},
    dispatchedAt:privateMarker,responseAt:Infinity,completedAt:-1};
  const snapshot={...fixture.snapshot,privateInput:privateMarker,
    cards:[{key:'story:'+privateMarker,sources:[privateUrl],title:{text:privateMarker,lang:'ro'}}]};
  const cursorEntries=Array.from({length:3},(_value,index)=>({...entry,id:'private-cursor-fixture-'+index,
    query:{...entry.query,cursor:'signed.'+index+'.'+privateMarker}}));
  const result=await observeUnmatchedJourney(t,{...fixture,entries:[entry,...cursorEntries],snapshot});
  const witness=result.rejection;
  assert.equal(witness.reason,'response-rejected');
  assert.deepEqual(Object.keys(witness).sort(),['reason','elapsedMs','expected','dom','candidate','firstDifference','mismatchFields','observation'].sort());
  assert.deepEqual(witness.mismatchFields,['language','cityId','countryCode']);
  assert.deepEqual(Object.keys(witness.candidate).sort(),[
    'kind','status','canceled','errorCode','publicErrorCode','request','page','requestId','dispatchedAt','responseAt','completedAt',
  ].sort());
  assert.equal(witness.candidate.status,200);assert.equal(witness.candidate.errorCode,'RESPONSE_REJECTED');
  assert.equal(witness.candidate.publicErrorCode,null);
  assert.deepEqual(witness.candidate.request,{locale:null,cityId:null,countryCode:null,hasCursor:false});
  assert.deepEqual(witness.candidate.page,{locale:null,cityId:null,countryCode:null,itemCount:1});
  for(const field of ['requestId','dispatchedAt','responseAt','completedAt'])assert.equal(witness.candidate[field],null);
  const publicDigest=value=>'sha256:'+createHash('sha256').update(value,'utf8').digest('hex');
  assert.deepEqual(witness.firstDifference,{index:0,expectedKey:publicDigest('article:'+privateMarker),observedKey:publicDigest('story:'+privateMarker)});
  assert.equal(JSON.stringify(result).includes(privateMarker),false);
  assert.equal(JSON.stringify(result).includes('private.example'),false);
  assert.equal(witness.observation.requestCount,4);assert.equal(witness.observation.omittedRequests,1);
  assert.equal(witness.observation.requests.length,3);
  assert.ok(witness.observation.requests.every(request=>request.request.hasCursor===true));
  const cursorEntry=cursorEntries[0];
  assert.equal(readingJourneyEntry([cursorEntry],null,'ro',fixture.city,snapshot),null);
  const cursorWitness=readingDiagnostics.readingJourneyRejectionEvidence([cursorEntry],null,'ro',fixture.city,snapshot);
  assert.equal(cursorWitness.reason,'no-candidate');assert.equal(cursorWitness.candidate.request.hasCursor,true);
  assert.equal(JSON.stringify(cursorWitness).includes(privateMarker),false);
});

test('diagnostics preserve first-page matching while changed source membership still fails strict reading acceptance',()=>{
  const fixture=unmatchedJourneyFixture();
  const expected={...native,key:fixture.page.items[0].key,sources:fixture.snapshot.cards[0].sources};
  const exact={...fixture.snapshot,cards:[card(expected,'ro')]};
  const changed={...exact,cards:[card(expected,'ro',{sources:['https://example.org/different-original']})]};
  for(const snapshot of [exact,changed]){
    assert.equal(readingJourneyEntry([fixture.entry],null,'ro',fixture.city,snapshot),fixture.entry);
    const witness=readingDiagnostics.readingJourneyRejectionEvidence([fixture.entry],null,'ro',fixture.city,snapshot);
    assert.equal(witness.reason,'matched');assert.equal(witness.firstDifference,null);assert.deepEqual(witness.mismatchFields,[]);
  }
  assert.equal(assessReading('ro',[expected],exact).pass,true);
  assert.equal(assessReading('ro',[expected],changed).pass,false);
});

test('the real reading CLI reaches its missing-Chrome guard without an import-cycle stall or network access',()=>{
  const directory=mkdtempSync(join(tmpdir(),'dlkt-reading-cli-'));
  try{
    const result=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/qa-live-reader.mjs',import.meta.url)),
      '--reading-languages','ro','en','--city','683506'],{
      cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:5000,maxBuffer:128*1024,
      env:{...process.env,DLKT_CHROME_BIN:join(directory,'chrome-does-not-exist')},
    });
    assert.equal(result.error,undefined,'CLI must reach its explicit guard before the 5s process timeout');
    assert.equal(result.signal,null);assert.equal(result.status,1);
    assert.match(result.stderr+result.stdout,/LIVE_BROWSER_CHROME_MISSING/u);
    assert.doesNotMatch(result.stderr+result.stdout,/unsettled top-level await/u);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

async function conditionalRecoveryFixture() {
  const {reviewedEvidenceDigest}=await import('../source/public/reviewed-event-briefs.js');
  const {newsroomRevisionPayload}=await import('../source/public/newsroom-readings.js');
  const {readDefaultRecoveryWitness,defaultRecoveryDeadline,matchedDefaultRecovery}=await import('../scripts/qa-live-reader.mjs');
  const date=new Date(REJECTION_OBSERVED_AT).toISOString(),url='https://www.dw.com/en/controlled-recovery/a-12345678',id='d'.repeat(24);
  const item={key:'article:'+id,kind:'global',card:{id,identity:url,sourceUrl:url,sourceIds:['news-unclassified'],publisher:'DW',date,observedAt:date,
    contentHash:'d'.repeat(64),title:'The meeting opens on Monday',summary:'Local representatives will meet at the city hall to discuss the next investment programme.'}};
  const evidenceSha256=await reviewedEvidenceDigest([item]);
  const copy={ro:{title:native.title,summary:native.summary},en:{title:'The local council approved a new public transport plan after a lengthy public debate.',
    summary:'Residents will receive additional public transport services under the new investment programme, which the council published on Monday.'}};
  const rows=Object.fromEntries(Object.entries(copy).map(([locale,fields])=>{
    const row={key:item.key,url,...fields,evidenceSha256,evidence:[{url,note:'Controlled synthetic evidence for this observer recovery regression.'}]};
    return [locale,{...row,revision:locale+'-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)}];
  }));
  const city={id:'683506',countryCode:'RO',name:'Bucharest'};
  const page={items:[{...item,editorialReading:{locale:'en',row:rows.en}}],language:'en',cityId:city.id,countryCode:city.countryCode,cityConfirmed:true,
    sourceScope:'all',filter:'all',period:'recent',epoch:'1',revision:1,generatedAt:date,
    expiresAt:new Date(REJECTION_OBSERVED_AT+120000).toISOString(),total:1,filteredTotal:1,articleTotal:1};
  return {city,item,page,rows,url,recoveryPolicy:{readWitness:readDefaultRecoveryWitness,
    extendDeadline:defaultRecoveryDeadline,matchRecovery:matchedDefaultRecovery}};
}

async function observeConditionalRecovery(t,mode) {
  const fixture=await conditionalRecoveryFixture(),before=JSON.stringify(fixture.page);
  t.mock.timers.enable({apis:['Date'],now:REJECTION_OBSERVED_AT});
  const privateMarker='PRIVATE_RECOVERY_QUERY_SECRET';
  const action=({start=REJECTION_OBSERVED_AT,reason='unavailable',delay=30000,acceptedAfter=40000,wrongCity=false,changedUrl=false}={})=>{
    const failedAt=start+(reason==='initial-timeout'?12000:8000),retryAt=failedAt+delay,acceptedAt=start+acceptedAfter;
    const query={lang:'en',category:'all',period:'recent',sourceScope:'all',readingFields:'3',lease:'page2',
      geographicHome:'3',city:wrongCity?'2643743':fixture.city.id,country:'RO',cityConfirmed:'1'};
    const requestUrl='https://www.dlkt.info/api/news-page?'+new URLSearchParams(query);
    const pending={method:'GET',uniqueQuery:true,query,requestUrl,dispatchedAt:start,responseAt:null,completedAt:null,
      failedAt:null,status:null,canceled:false,error:null,page:null,readingPage:null};
    const failed=reason==='initial-timeout'?{...pending,canceled:true,error:'canceled',failedAt}:
      {...pending,status:503,responseAt:failedAt-1,completedAt:failedAt,transientFailure:'NEWS_CORPUS_UNAVAILABLE',
        responseMetadata:{vercelRequestId:'sfo1::recovery-fixture-failed',retryAfterSeconds:delay/1000}};
    const retry={...pending,dispatchedAt:retryAt,
      requestUrl:requestUrl+(changedUrl?'&privateToken='+privateMarker:''),
      query:changedUrl?{...query,privateToken:privateMarker}:query};
    const accepted={...retry,status:200,responseAt:acceptedAt-1,completedAt:acceptedAt,
      page:fixture.page,readingPage:fixture.page,responseMetadata:{vercelRequestId:'sfo1::recovery-fixture-accepted'}};
    const witness=phase=>({reason,delayMs:delay,failedAt,phase,requestNumber:1,actionStartedAt:start});
    return {pending,failed,retry,accepted,witness,frame(){
      const now=Date.now();
      if(now<failedAt)return {entries:[pending],witness:null,ready:false};
      if(now<retryAt)return {entries:[failed],witness:witness('waiting'),ready:false};
      return now<acceptedAt?{entries:[failed,retry],witness:witness('retrying'),ready:false}:
        {entries:[failed,accepted],witness:witness('recovered'),ready:true};
    }};
  };
  const first=action({reason:mode==='timeout'||mode==='pending-without-failure'?'initial-timeout':'unavailable',
    delay:mode==='timeout'||mode==='pending-without-failure'?1000:30000,
    acceptedAfter:mode==='timeout'?20000:40000,wrongCity:mode==='wrong-city',changedUrl:mode==='changed-url'});
  const replacement=mode==='changed-action'?action({start:REJECTION_OBSERVED_AT+20000,delay:1000,acceptedAfter:15000}):null;
  const frame=()=>{
    if(mode==='pending-without-failure')return {entries:Date.now()<REJECTION_OBSERVED_AT+13000?[]:[first.retry],
      witness:Date.now()<REJECTION_OBSERVED_AT+12000?null:first.witness('retrying'),ready:false};
    if(replacement&&Date.now()>=REJECTION_OBSERVED_AT+20000){
      const current=replacement.frame();return {...current,entries:[first.failed,...current.entries]};
    }
    return first.frame();
  };
  let batch=0,locale='en',crossedDeadline=false;const saved=[];
  const result=await observeReadingJourney({origin:'https://www.dlkt.info',city:fixture.city,locales:['en','ro','en'],
    recoveryPolicy:fixture.recoveryPolicy,
    traffic:{next:()=>++batch,settle:async()=>{},entries:current=>current===1?frame().entries:[],
      readings:(_current,readingLocale)=>({status:200,error:null,catalog:{version:1,locale:readingLocale,rows:[fixture.rows[readingLocale]]}})},
    cdp:async method=>method==='Runtime.evaluate'?{result:{objectId:'document'}}:
      method==='Runtime.callFunctionOn'?{result:{value:true}}:{},
    evaluate:async(_cdp,expression)=>{
      if(expression.includes('function readVisibleNews')){
        const current=batch===1?frame():{ready:true,witness:null};
        if(mode==='late-observer'&&batch===1&&current.ready&&!crossedDeadline){t.mock.timers.tick(20001);crossedDeadline=true;}
        return {locale,busy:current.ready?'false':'true',newsroom:current.ready?'ready':'pending',
          recovery:current.witness?JSON.stringify(current.witness):null,
          context:{selection:'browse',sourceScope:'all',filter:'all',period:'recent'},
          cards:current.ready?[{key:fixture.item.key,title:{text:fixture.rows[locale].title,lang:locale},titleLang:locale,
            summary:{text:fixture.rows[locale].summary,lang:locale},credit:'DLKT · DW',reviewed:fixture.rows[locale].revision,sources:[fixture.url]}]:[]};
      }
      const changed=/picker\.value=("[^"]+")/u.exec(expression);if(changed)locale=JSON.parse(changed[1]);return true;
    },
    pause:async delay=>{assert.equal(delay,100);t.mock.timers.tick(delay);},
    saveStage:async(_page,queue)=>saved.push(queue.locale),
  });
  assert.equal(JSON.stringify(fixture.page),before,'recovery observation cannot rewrite the captured edition');
  return {result,saved,elapsedMs:Date.now()-REJECTION_OBSERVED_AT,privateMarker};
}

test('one proved 503 recovery completes the real language round trip after its existing cooldown without weakening coverage',async t=>{
  const {result,saved,elapsedMs}=await observeConditionalRecovery(t,'503');
  assert.equal(result.pass,true,JSON.stringify(result));assert.deepEqual(saved,['en','ro','en']);
  assert.equal(elapsedMs,40000);assert.ok(result.stages.every(stage=>stage.pass&&stage.complete===1&&stage.total===1));
  const observed=result.stages[0].observation;
  assert.equal(observed.startedAt,REJECTION_OBSERVED_AT);assert.equal(observed.elapsedMs,40000);
  assert.equal(observed.firstMatchedAfterMs,40000);assert.equal(observed.recovery.proved,true);
  assert.equal(observed.recovery.extension.deadlineAt,REJECTION_OBSERVED_AT+60000);
  assert.equal(observed.recovery.extension.clientActionLimitMs,54000);assert.equal(observed.recovery.extension.renderAllowanceMs,6000);
  assert.equal(observed.requestCount,2);assert.equal(observed.omittedRequests,0);
  assert.deepEqual(observed.requests.map(entry=>entry.status),[503,200]);
  assert.ok(observed.requests.every(entry=>entry.sameRequestAsFailure===true));
  assert.equal(observed.requests[1].completedAt-observed.requests[1].dispatchedAt,2000,'observation time is not HTTP latency');
});

test('a proved initial header timeout and one-second retry can complete after 18s through the existing helper contract',async t=>{
  const {result,elapsedMs}=await observeConditionalRecovery(t,'timeout');
  assert.equal(result.pass,true,JSON.stringify(result));assert.equal(elapsedMs,20000);
  const observed=result.stages[0].observation;
  assert.equal(observed.recovery.witness.reason,'initial-timeout');assert.equal(observed.recovery.witness.delayMs,1000);
  assert.equal(observed.recovery.proved,true);assert.equal(observed.firstMatchedAfterMs,20000);
  assert.deepEqual(observed.requests.map(entry=>[entry.status,entry.canceled]),[[null,true],[200,false]]);
});

test('a five-second pending request without its claimed failed GET cannot extend the 18s default',async t=>{
  const {result,saved,elapsedMs}=await observeConditionalRecovery(t,'pending-without-failure');
  assert.equal(result.status,'READING_NOT_MEASURED');assert.equal(result.pass,false);assert.deepEqual(saved,[]);
  assert.equal(elapsedMs,18000);assert.equal(result.rejection.reason,'request-pending');
  const observed=result.rejection.observation;
  assert.equal(observed.recovery.extension,null);assert.equal(observed.recovery.proved,false);
  assert.equal(observed.firstMatchedAfterMs,null);assert.equal(observed.requestCount,1);
  assert.equal(observed.requests[0].status,null);assert.equal(observed.requests[0].publicErrorCode,null);
  assert.equal(REJECTION_OBSERVED_AT+elapsedMs-observed.requests[0].dispatchedAt,5000);
});

test('a genuine 503 recovery for another city cannot enlarge the requested language stage',async t=>{
  const {result,elapsedMs}=await observeConditionalRecovery(t,'wrong-city');
  assert.equal(result.status,'READING_NOT_MEASURED');assert.equal(result.pass,false);assert.equal(elapsedMs,18000);
  assert.equal(result.rejection.observation.recovery.contextMatches,false);
  assert.equal(result.rejection.observation.recovery.extension,null);assert.equal(result.rejection.observation.recovery.proved,false);
});

test('an otherwise matching 200 from a different URL cannot borrow a proved recovery deadline or expose its private query',async t=>{
  const {result,saved,elapsedMs,privateMarker}=await observeConditionalRecovery(t,'changed-url');
  assert.equal(result.status,'READING_NOT_MEASURED');assert.equal(result.pass,false);assert.deepEqual(saved,[]);
  assert.equal(elapsedMs,60000);assert.equal(result.rejection.reason,'recovery-unproved');
  const observed=result.rejection.observation;
  assert.equal(observed.recovery.extension.deadlineAt,REJECTION_OBSERVED_AT+60000);
  assert.equal(observed.recovery.proved,false);assert.equal(observed.firstMatchedAfterMs,null);
  assert.equal(observed.requests.at(-1).sameRequestAsFailure,false);
  assert.equal(JSON.stringify(result).includes(privateMarker),false);
});

test('a second valid recovery action cannot reset the original bound or supply its accepted page',async t=>{
  const {result,saved,elapsedMs}=await observeConditionalRecovery(t,'changed-action');
  assert.equal(result.status,'READING_NOT_MEASURED');assert.equal(result.pass,false);assert.deepEqual(saved,[]);
  assert.equal(elapsedMs,60000);assert.equal(result.rejection.reason,'recovery-unproved');
  const observed=result.rejection.observation;
  assert.equal(observed.recovery.extension.actionStartedAt,REJECTION_OBSERVED_AT);
  assert.equal(observed.recovery.extension.deadlineAt,REJECTION_OBSERVED_AT+60000);
  assert.equal(observed.recovery.witness.actionStartedAt,REJECTION_OBSERVED_AT+20000);
  assert.equal(observed.recovery.contextMatches,false);assert.equal(observed.recovery.proved,false);
  assert.equal(observed.firstMatchedAfterMs,null);
});

test('a valid retry completed within 54s is not accepted when the awaited matching DOM arrives after the fixed 60s bound',async t=>{
  const {result,saved,elapsedMs}=await observeConditionalRecovery(t,'late-observer');
  assert.equal(result.status,'READING_NOT_MEASURED');assert.equal(result.pass,false);assert.deepEqual(saved,[]);
  assert.ok(elapsedMs>=60001&&elapsedMs<=60101);
  assert.equal(result.rejection.reason,'observation-deadline-exceeded');
  const observed=result.rejection.observation;
  assert.equal(observed.recovery.extension.deadlineAt,REJECTION_OBSERVED_AT+60000);
  assert.equal(observed.firstMatchedAfterMs,null);assert.equal(observed.requests.at(-1).completedAt,REJECTION_OBSERVED_AT+40000);
});
