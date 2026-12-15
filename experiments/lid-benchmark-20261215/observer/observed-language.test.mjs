import test from 'node:test';
import assert from 'node:assert/strict';
import {assessObservedReading,assessReading,observedAvailableReadingFields,expectedReadings,verifiedPreparedReading} from '../scripts/qa-reading-language.mjs';
import {observedLanguageEvidence} from '../scripts/qa-field-language.mjs';
const title='Wanaastronomia wamethibitisha mashimo mawili meusi yenye uzito mkubwa sana yaliyo karibu isivyo kawaida';
const summary='Uchunguzi wa miale ya eksirei kwa Chandra na vipimo vya mwanga kwa MUSE vinaonyesha umbali unaokadiriwa kwenye taswira wa takriban miaka 570 ya mwanga. Tunayaona mashimo hayo kama yalivyokuwa wakati ulimwengu ulikuwa na umri wa karibu miaka bilioni mbili.';
const source='https://example.com/original';
const reading={key:'native',title,summary,language:'sw',sources:[source]};
const card={key:'native',title:{text:title,lang:'sw'},titleLang:'sw',summary:{text:summary,lang:'sw'},sources:[source]};
test('real expanded evidence is required for displayed Swahili and ambiguous Indonesian/Malay labels',async()=>{
  assert.equal(assessReading('sw',[reading],{locale:'sw',cards:[card]}).pass,false);
  assert.equal((await assessObservedReading('sw',[reading],{locale:'sw',cards:[card]})).pass,true);
  assert.deepEqual(await observedAvailableReadingFields(reading,'sw'),{title:'source',summary:'source'});
  const english='The city council approved a new public transport plan after a lengthy debate on Tuesday.';
  for(const locale of ['id','ms','sw']){
    const evidence=await observedLanguageEvidence(locale,[english,'NASA Chandra MUSE']);
    assert.equal(evidence.field(english),false);
    assert.equal(evidence.publisher('NASA Chandra MUSE'),false);
    const wrong={...reading,language:locale,title:english,summary:english+' It enters into effect next month.'};
    const shown={...card,title:{text:wrong.title,lang:locale},titleLang:locale,summary:{text:wrong.summary,lang:locale}};
    assert.equal((await assessObservedReading(locale,[wrong],{locale,cards:[shown]})).pass,false);
  }
  const changed={...card,summary:{text:summary+' A different language excerpt.',lang:'sw'}};
  assert.equal((await assessObservedReading('sw',[reading],{locale:'sw',cards:[changed]})).pass,false);
});

test('reviewed and publisher evidence must match both exact visible wording and the expanded language evidence',async()=>{
  const foreign={...reading,language:'en',title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',summary:'The council said the revised public transport plan would enter into effect the following month.'};
  const brief={revision:'reviewed-revision',title,summary,credit:'DLKT INFO'};
  const reviewed={...card,reviewed:brief.revision,credit:brief.credit};
  const assessment=(expected,row)=>assessObservedReading('sw',[expected],{locale:'sw',cards:[row]});
  assert.equal((await assessment({...foreign,brief},reviewed)).pass,true);
  assert.deepEqual(await observedAvailableReadingFields({...foreign,brief},'sw'),{title:'reviewed',summary:'reviewed'});
  assert.equal((await assessment({...foreign,brief},{...reviewed,reviewed:'wrong'})).pass,false);
  const publisherReading={locale:'sw',title,summary,url:'https://example.com/sw/article',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',credit:'Publisher'};
  const publisher={url:publisherReading.url,licenseUrl:publisherReading.licenseUrl,credit:publisherReading.credit,title:true,summary:true};
  assert.equal((await assessment({...foreign,publisherReading},{...card,publisher})).pass,true);
  assert.deepEqual(await observedAvailableReadingFields({...foreign,publisherReading},'sw'),{title:'publisher',summary:'publisher'});
  assert.equal((await assessment({...foreign,publisherReading},{...card,publisher:{...publisher,licenseUrl:'https://example.com/wrong'}})).pass,false);
  const wrong={...card,title:{text:foreign.title,lang:'sw'},summary:{text:foreign.summary,lang:'sw'}};
  assert.equal((await assessment({...foreign,brief:{...brief,title:foreign.title,summary:foreign.summary}},
    {...wrong,reviewed:brief.revision,credit:brief.credit})).pass,false);
  assert.equal((await assessment({...foreign,publisherReading:{...publisherReading,title:foreign.title,summary:foreign.summary}},
    {...wrong,publisher})).pass,false);
});
test('existing prepared receipt is independently confirmed with its exact visible fields and never merely relabeled',async()=>{
  const {newsTranslationContext}=await import('../source/public/news-page-contracts.js');
  const {EDITORIAL_TRANSLATION_VERSION,EDITORIAL_TRANSLATION_PROVIDER}=await import('../source/public/editorial-translation-contracts.js');
  const at=Date.parse('2026-12-12T12:00:00.000Z'),contentHash='b'.repeat(64);
  const item={kind:'global',key:'article:'+ 'a'.repeat(24),card:{kind:'publication',dateLabel:'Published',id:'a'.repeat(24),contentHash,sourceIds:['ecb-news'],sourceUrl:'https://www.ecb.europa.eu/example',publisher:'ECB',title:'The council will discuss transport plans on Monday',summary:'The council has published the agenda for the next meeting and invited local representatives.',observedAt:new Date(at-1000).toISOString()}};
  const page={language:'sw',countryCode:'KE',epoch:'21',generatedAt:new Date(at-2000).toISOString(),expiresAt:new Date(at+120000).toISOString()};
  const context=newsTranslationContext(item,'21','sw');assert.ok(context);
  const translated={version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'c'.repeat(64),expiresAt:new Date(at+60000).toISOString(),provider:EDITORIAL_TRANSLATION_PROVIDER,
    fields:{title,summary},outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}};
  const record={...item,editorialReading:null,preparedTranslation:{contentHash,reading:translated}};
  assert.equal(verifiedPreparedReading(record,page,at),null);
  const [expected]=await expectedReadings({...page,items:[record]},null,at);assert.ok(expected.prepared);
  assert.deepEqual(await observedAvailableReadingFields(expected,'sw',at),{title:'prepared',summary:'prepared'});
  const lang='sw-x-mtfrom-en',row={key:item.key,title:{text:title,lang},titleLang:lang,summary:{text:summary,lang},sources:[item.card.sourceUrl],
    machine:{status:'ready',fields:'translated',title:'translated',summary:'translated',attribution:true}};
  assert.equal((await assessObservedReading('sw',[expected],{locale:'sw',cards:[row]},1,at)).pass,true);
  assert.equal((await assessObservedReading('sw',[expected],{locale:'sw',cards:[row]},1,at+60000)).pass,false);
  for(const change of [{contentHash:'d'.repeat(64)},{reading:{...translated,fields:{title:item.card.title,summary:item.card.summary}}}]){
    const [rejected]=await expectedReadings({...page,items:[{...record,preparedTranslation:{...record.preparedTranslation,...change}}]},null,at);
    assert.equal(rejected.prepared,null);
  }
});
