import assert from 'node:assert/strict';

const normalized=value=>typeof value==='string'?value.normalize('NFC').replace(/\s+/gu,' ').trim():'';
const textPair=card=>[normalized(card.title),normalized(card.summary)];
const key=card=>card.kind+':'+card.id;

// Reviewed comparison input must be assembled independently of the browser and the
// production locale resolver. The UI language and DOM lang attributes are not proof.
export function assertReaderLanguageLeg(state,page,manifest,locale){
 assert.equal(state.locale,locale,'LIVE_LANGUAGE_UI');
 assert.equal(state.pickerLocale,locale,'LIVE_LANGUAGE_PICKER');
 assert.equal(page.context.language,locale,'LIVE_LANGUAGE_RESPONSE');
 for(const field of ['cityId','countryCode','sourceScope','filter','period']){
  assert.equal(page.context[field],manifest.context[field],'LIVE_LANGUAGE_CONTEXT_'+field);
 }
 assert.equal(page.selection,'browse','LIVE_LANGUAGE_SELECTION');
 assert.equal(page.revision,manifest.revision,'LIVE_LANGUAGE_REVISION');
 assert.equal(page.epoch,manifest.epoch,'LIVE_LANGUAGE_EPOCH');
 const expected=manifest.cards.filter(item=>item.copy?.[locale]!=null);
 const actual=[...state.stream,...state.discoveries];
 assert.ok(expected.some(card=>card.kind==='news'),'LIVE_LANGUAGE_NO_REVIEWED_NEWS');
 assert.ok(actual.some(card=>card.kind==='news'),'LIVE_LANGUAGE_EMPTY');
 const deliveredKeys=page.items.map(item=>item.key);
 assert.ok(deliveredKeys.every(value=>typeof value==='string'&&value.length>0),'LIVE_LANGUAGE_DELIVERED_KEY');
 assert.equal(new Set(deliveredKeys).size,deliveredKeys.length,'LIVE_LANGUAGE_DUPLICATE_DELIVERED_KEY');
 assert.deepEqual(state.stream.map(card=>card.key),deliveredKeys,'LIVE_LANGUAGE_NEWS_ORDER_OR_COVERAGE');
 const deliveredByKey=new Map(page.items.map(item=>[item.key,item]));
 assert.equal(state.extraDiscoveries,0,'LIVE_LANGUAGE_UNREVIEWED_DISCOVERY_TAIL');
 const expectedByKey=new Map(expected.map(card=>[key(card),card]));
 assert.equal(expectedByKey.size,expected.length,'LIVE_LANGUAGE_DUPLICATE_EVIDENCE');
 assert.equal(new Set(actual.map(key)).size,actual.length,'LIVE_LANGUAGE_DUPLICATE_CARD');
 for(const card of actual){
  const wanted=expectedByKey.get(key(card));
  assert.ok(wanted,'LIVE_LANGUAGE_UNREVIEWED_CARD');
  assert.ok(card.copyVisible===true,'LIVE_LANGUAGE_COPY_HIDDEN');
  const copy=wanted.copy[locale], expectedText=textPair(copy);
  assert.ok(expectedText.every(Boolean),'LIVE_LANGUAGE_INCOMPLETE_EVIDENCE');
  const observedText=textPair(card);
  assert.equal(observedText[0],expectedText[0],'LIVE_LANGUAGE_TITLE');
  assert.equal(observedText[1],expectedText[1],'LIVE_LANGUAGE_SUMMARY');
  assert.equal(card.source,wanted.source,'LIVE_LANGUAGE_SOURCE');
  assert.ok(new URL(wanted.source).protocol==='https:','LIVE_LANGUAGE_UNSAFE_SOURCE');
  if(card.kind==='news'){
   const apiItem=deliveredByKey.get(card.key);
   assert.ok(apiItem&&apiItem.id===card.id&&apiItem.domStory===wanted.story&&
    apiItem.urls.includes(wanted.source),'LIVE_LANGUAGE_API_IDENTITY');
   assert.equal(card.domStory,wanted.story,'LIVE_LANGUAGE_STORY');
  } else {
   assert.equal(card.afterNews,copy.afterNews,'LIVE_LANGUAGE_DISCOVERY_CADENCE');
  }
 }
 assert.equal(actual.length,expected.length,'LIVE_LANGUAGE_COVERAGE');
 return {locale,news:state.stream.length,discoveries:state.discoveries.length};
}

export function assertBucharestLanguageJourney(legs,manifest,receipt){
 assert.equal(manifest.commit,receipt.gitCommitSha,'LIVE_LANGUAGE_COMMIT');
 assert.ok(/^[a-f0-9]{40}$/u.test(manifest.commit),'LIVE_LANGUAGE_COMMIT');
 assert.equal(manifest.context.cityId,'683506','LIVE_LANGUAGE_NOT_BUCHAREST');
 assert.equal(manifest.context.countryCode,'RO','LIVE_LANGUAGE_NOT_ROMANIA');
 assert.equal(legs.length,3,'LIVE_LANGUAGE_LEGS');
 assert.ok(manifest.cards.some(card=>card.kind==='news'&&card.copy?.ro&&card.copy?.fr&&
  textPair(card.copy.ro).every((field,index)=>field&&field!==textPair(card.copy.fr)[index])),
 'LIVE_LANGUAGE_NO_DISTINCT_BILINGUAL_WITNESS');
 const locales=['ro','fr','ro'];
 return legs.map(({state,page},index)=>assertReaderLanguageLeg(state,page,manifest,locales[index]));
}
