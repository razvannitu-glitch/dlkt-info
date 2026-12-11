import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCALES,MESSAGE_KEYS,MESSAGES,CATEGORY_LABELS,messageParameters} from '../.build/src/i18n/catalog.js';
import {resolveLocale,localeFromUrl,localeFromPreference,localeFromCountry,localeUrl,t,categoryLabel} from '../.build/src/i18n/locale.js';
import {PUBLIC_EDITORIAL_CATEGORIES} from '../.build/src/iceo/editorial-categories.js';
import {parseExploreState,exploreUrl} from '../.build/src/explore/state.js';

const expected=['en','ro','fr','es','pt','de','it','nl','pl','tr','ru','uk','ar','he','fa','ur','hi','bn','zh-Hans','zh-Hant','ja','ko','id','ms','vi','th','sw','ta','te','fil'];

test('the shipped catalog identifies all30 locales and four RTL interfaces without country restrictions',()=>{
  assert.deepEqual(LOCALES.map(value=>value.code),expected);
  assert.equal(new Set(LOCALES.map(value=>value.nativeName)).size,30);
  assert.deepEqual(LOCALES.filter(value=>value.direction==='rtl').map(value=>value.code),['ar','he','fa','ur']);
  assert.ok(Object.isFrozen(LOCALES));
  for(const value of LOCALES){assert.ok(Object.isFrozen(value));assert.ok(value.nativeName.trim());assert.equal(Intl.getCanonicalLocales(value.code)[0],value.code);}
});

test('all 30 dictionaries contain exactly 234 messages and 20 categories with identical placeholder contracts',()=>{
  assert.equal(MESSAGE_KEYS.length,234);assert.equal(new Set(MESSAGE_KEYS).size,234);
  assert.equal(PUBLIC_EDITORIAL_CATEGORIES.length,20);
  assert.deepEqual(Object.keys(MESSAGES),expected);assert.deepEqual(Object.keys(CATEGORY_LABELS),expected);
  for(const locale of expected){
    const dictionary=MESSAGES[locale];
    assert.ok(Object.isFrozen(dictionary));assert.ok(Object.isFrozen(CATEGORY_LABELS[locale]));
    assert.deepEqual(Object.keys(dictionary),[...MESSAGE_KEYS]);
    assert.deepEqual(Object.keys(CATEGORY_LABELS[locale]),[...PUBLIC_EDITORIAL_CATEGORIES]);
    for(const key of MESSAGE_KEYS){
      assert.equal(typeof dictionary[key],'string');assert.ok(dictionary[key].trim(),locale+':'+key);
      assert.deepEqual(messageParameters(dictionary[key]),messageParameters(MESSAGES.en[key]),locale+':'+key);
      assert.doesNotMatch(dictionary[key],/TODO|TRANSLATE_ME|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Surrogate}]/u);
    }
    for(const category of PUBLIC_EDITORIAL_CATEGORIES)assert.ok(categoryLabel(locale,category).trim(),locale+':'+category);
  }
});

test('non-English locales supply their own reading, lookup and coverage copy instead of silent English inheritance',()=>{
  for(const locale of expected.filter(value=>value!=='en')){
    for(const key of ['navToday','lookupError','coverage','openSource','originalContentNote','followExcludedConflicts','storyReports','storyReportsNote','storyCoverageAdded','returnClosingDate','returnContractNotice','returnContractAward','returnContractCancelled','photoDetailsLabel','photoEditorialLabel','photoEditorialNote','photoContextNote']){
      assert.notEqual(MESSAGES[locale][key],MESSAGES.en[key],locale+':'+key);
    }
  }
  assert.notEqual(categoryLabel('zh-Hans','world'),categoryLabel('zh-Hant','world'));
  assert.notEqual(MESSAGES.ja.language,MESSAGES['zh-Hans'].language);
});

test('every message interpolates its declared values and preserves original-script names',()=>{
  for(const locale of expected){
    for(const key of MESSAGE_KEYS){
      const params=Object.fromEntries([...new Set(messageParameters(MESSAGES[locale][key]))].map(name=>[name,['count','remaining','total','local','national'].includes(name)?12:name==='time'?'14:32':'東京']));
      const result=t(locale,key,params);
      assert.doesNotMatch(result,/\{[a-zA-Z]+\}/u,locale+':'+key);
      if(Object.values(params).includes('東京'))assert.ok(result.includes('東京'),locale+':'+key);
    }
  }
  assert.equal(t('fr','checkedAt',{time:'14:32'}),'Vérifié à 14:32');
  assert.match(t('ar','matchingStories',{count:1234}),new RegExp(new Intl.NumberFormat('ar').format(1234)));
});

test('canonical regional and script tags negotiate to the explicitly shipped locale',()=>{
  for(const [tag,locale] of [
    ['en-GB','en'],['FR-fr','fr'],['pt-BR','pt'],['es-419','es'],['ro-RO','ro'],
    ['zh','zh-Hans'],['zh-CN','zh-Hans'],['zh-SG','zh-Hans'],['zh-TW','zh-Hant'],
    ['zh-HK','zh-Hant'],['zh-MO','zh-Hant'],['zh-Hant-CN','zh-Hant'],['zh-Hans-TW','zh-Hans'],
    ['tl-PH','fil'],['fil-PH','fil'],['iw-IL','he'],['in-ID','id'],['ja-JP','ja'],['ko-KR','ko'],
    ['de-DE-u-co-phonebk','de'],['ar-EG-u-nu-latn','ar'],['zh-TW-u-ca-chinese','zh-Hant'],
  ])assert.equal(resolveLocale(tag,['de']),locale,tag);
});

test('without a country hint an absent entry language uses the browser and a malformed entry uses English',()=>{
  assert.equal(resolveLocale(null,['zz-ZZ','uk-UA','fr']),'uk');
  assert.equal(resolveLocale(undefined,['zz-ZZ','zh-HK']),'zh-Hant');
  assert.equal(resolveLocale('https://www.dlkt.info/?city=1850147',['ja-JP','fr']),'ja');
  assert.equal(resolveLocale('/?explore=1',['ar']),'ar');
  assert.equal(resolveLocale('https://www.dlkt.info/?lang=unknown',['fr']),'en');
  assert.equal(resolveLocale('xx',['fr']),'en');
  assert.equal(resolveLocale('',['fr']),'en');
  assert.equal(resolveLocale('https://www.dlkt.info/?lang=fr',['ja']),'fr');
  assert.equal(resolveLocale(null,[]),'en');
  assert.equal(resolveLocale(null,['zz-ZZ']),'en');
});

test('duplicate and malicious language parameters fail closed without using an arbitrary first value',()=>{
  for(const query of ['lang=fr&lang=ar','lang=fr&lang=fr','lang=fr&l%61ng=ar','lang=',
    'lang=..%2F..%2Far','lang=%3Cscript%3E','lang=%D0%B0r','lang=__proto__',
    'lang=constructor','lang=fr%00','lang=en_US','lang=en-u','lang=en-x','lang=de-DE-u-u-co-phonebk','lang='+('en-'.repeat(50)+'US')]){
    const url='https://www.dlkt.info/?'+query;
    assert.equal(localeFromUrl(url),null,query);
    assert.equal(resolveLocale(url,['fr','ar']),'en',query);
  }
  assert.equal(localeFromUrl('https://www.dlkt.info/?lang=%66%72'),'fr');
  assert.equal(localeFromUrl('https://www.dlkt.info/#lang=ar'),null);
  assert.equal(localeFromUrl('javascript:alert(1)?lang=fr'),null);
  assert.equal(resolveLocale('javascript:alert(1)?lang=fr',['fr']),'en');
});

test('language URLs preserve city, country, category, repeated unrelated parameters and the exact hash',()=>{
  const input=new URL('https://www.dlkt.info/?explore=1&city=1850147&country=JP&category=culture&ref=one&ref=two&lang=en#card=original-123');
  const before=input.href,explore=parseExploreState(input),next=localeUrl(input,'ar'),url=new URL(next);
  assert.equal(input.href,before);
  assert.deepEqual(url.searchParams.getAll('ref'),['one','two']);
  assert.equal(url.hash,'#card=original-123');assert.equal(localeFromUrl(next),'ar');
  assert.deepEqual(parseExploreState(next),explore);
  assert.equal(localeFromUrl(exploreUrl(next,{...explore,cityId:'2988507',countryCode:'FR'})),'ar');
  assert.equal(localeFromUrl(localeUrl(next,'fr')),'fr');
  assert.equal(new URL(localeUrl('https://www.dlkt.info/?lang=en&lang=de','ro')).searchParams.getAll('lang').length,1);
  assert.equal(localeUrl('/?city=1850147#cards','ja'),'/?city=1850147&lang=ja#cards');
});

test('an Explore country URL is not evidence of the reader current country',()=>{
  for(const country of ['JP','FR','ZA','US','RO','SA','IL']){
    assert.equal(resolveLocale('https://www.dlkt.info/?country='+country,['pl-PL']),'pl');
    assert.equal(resolveLocale('https://www.dlkt.info/?country='+country+'&lang=hi',['en']),'hi');
  }
});

test('RTL sentences isolate substituted names and discard injected directional overrides only within UI parameters',()=>{
  for(const locale of ['ar','he','fa','ur']){
    const result=t(locale,'mentioning',{city:'Paris'});
    assert.ok(result.includes('\u2068Paris\u2069'));
    assert.equal((result.match(/\u2068/gu)??[]).length,1);
    assert.equal((result.match(/\u2069/gu)??[]).length,1);
    const parameter='Paris\u202eXYZ\u202c';
    assert.ok(t(locale,'mentioning',{city:parameter}).includes('\u2068ParisXYZ\u2069'));
    assert.equal(parameter,'Paris\u202eXYZ\u202c');
  }
  assert.equal(t('en','mentioning',{city:'東京'}),'Mentioning 東京');
  const markup='<img src=x onerror=alert(1)>';
  assert.equal(t('en','mentioning',{city:markup}),'Mentioning '+markup,'t returns text; DOM integration must use textContent');
});

test('missing messages, categories or placeholders fail loudly rather than falling back to English',()=>{
  assert.throws(()=>t('xx','navToday'),/I18N_LOCALE_INVALID/);
  assert.throws(()=>t('fr','missingKey'),/I18N_MESSAGE_INVALID/);
  assert.throws(()=>t('fr','__proto__'),/I18N_MESSAGE_INVALID/);
  assert.throws(()=>t('fr','mentioning'),/I18N_PARAMETERS_INVALID/);
  assert.throws(()=>t('fr','navToday',{extra:'value'}),/I18N_PARAMETERS_INVALID/);
  assert.throws(()=>t('fr','matchingStories',{count:NaN}),/I18N_PARAMETER_VALUE_INVALID/);
  assert.throws(()=>categoryLabel('fr','unsupported'),/I18N_CATEGORY_INVALID/);
  assert.throws(()=>categoryLabel('xx','world'),/I18N_LOCALE_INVALID/);
  assert.throws(()=>localeUrl('https://www.dlkt.info/','xx'),/I18N_LOCALE_INVALID/);
  assert.throws(()=>localeUrl('javascript:alert(1)','fr'),/I18N_URL_INVALID/);
});


test('only exact supported manual preferences survive persistence validation',()=>{
  for(const locale of expected)assert.equal(localeFromPreference(locale),locale);
  for(const invalid of [null,undefined,{},[],0,true,'','RO','ro-RO',' en','en ','{"locale":"ro"}','__proto__','<script>','x'.repeat(1000)]){
    assert.equal(localeFromPreference(invalid),null);
  }
});

test('current country defaults to its supported language while multilingual countries negotiate browser choices',()=>{
  assert.equal(localeFromCountry('RO',['en-GB']),'ro');
  assert.equal(localeFromCountry('DE',['en-GB']),'de');
  assert.equal(localeFromCountry('JP',['en-GB']),'ja');
  assert.equal(localeFromCountry('CA',['fr-CA','en-CA']),'fr');
  assert.equal(localeFromCountry('CA',['en-CA','fr-CA']),'en');
  assert.equal(localeFromCountry('CA',['de-DE','fr-CA']),'fr');
  assert.equal(localeFromCountry('CA',['ja-JP']),'en');
  assert.equal(localeFromCountry('CH',['it-CH','en']),'it');
  assert.equal(localeFromCountry('IN',['ta-IN','en']),'ta');
  assert.equal(localeFromCountry('TW',['en']),'zh-Hant');
  assert.equal(localeFromCountry('HK',[]),'zh-Hant');
  assert.equal(localeFromCountry('EE',['ro']),null,'an unshipped national language leaves browser fallback available');
  assert.equal(localeFromCountry('ZZ',['ro']),null);
  assert.equal(localeFromCountry('XX',['ro']),null,'a syntactically valid but unknown country is not English');
  for(const invalid of [undefined,null,{},'','romania','ro','__proto__','RO?lang=ar'])assert.equal(localeFromCountry(invalid,['fr']),null);
});

test('reader locale priority is valid manual preference, entry URL, current country, then browser fallback',()=>{
  const url='https://www.dlkt.info/?explore=1&country=JP';
  assert.equal(resolveLocale(url+'&lang=fr',['ar'],{manualLocale:'en',countryCode:'RO'}),'en');
  assert.equal(resolveLocale(url+'&lang=fr',['ar'],{countryCode:'RO'}),'fr','an entry URL remains available before a manual choice');
  assert.equal(resolveLocale(url,['ar'],{manualLocale:'en',countryCode:'RO'}),'en');
  assert.equal(resolveLocale(url,['en'],{countryCode:'RO'}),'ro');
  assert.equal(resolveLocale(url,['ar'],{countryCode:'EE'}),'ar');
  assert.equal(resolveLocale(url,['ro-RO','en-GB'],{countryCode:'EE'}),'ro');
  assert.equal(resolveLocale(url,['ro-RO'],{countryCode:'ZZ'}),'ro');
  assert.equal(resolveLocale(url,['zz-ZZ'],{countryCode:'EE'}),'en');
  assert.equal(resolveLocale(url,['ar'],{manualLocale:'{"locale":"en"}'}),'ar');
  assert.equal(resolveLocale(url,['ar'],{manualLocale:'unknown',countryCode:'RO'}),'ro');
  assert.equal(resolveLocale(url,['ar']), 'ar');
  for(const invalid of ['lang=unknown','lang=fr&lang=ar','lang=','lang=%3Cscript%3E']){
    assert.equal(resolveLocale(url+'&'+invalid,['fr'],{manualLocale:'ro',countryCode:'RO'}),'ro',invalid);
    assert.equal(resolveLocale(url+'&'+invalid,['fr'],{countryCode:'RO'}),'ro','an invalid entry does not override the detected country: '+invalid);
    assert.equal(resolveLocale(url+'&'+invalid,['en'],{countryCode:'CA',languageRegion:'QC'}),'fr','the verified IP region also survives malformed language links');
  }
});

// The new control labels and dynamic counts use the same central catalog, not a second fallback dictionary.
test('homepage control copy exists for every shipped locale and localizes the complete count sentence',()=>{
 const homeKeys=["homeTodayNews","homeRecentNews","homeNationalSources","homeInternationalSources","homeOriginalSources","homeNewsSourceLanguage","homeAllSourceLanguages","homeSourcesInLanguage","homeEnglishEdition","homeSwitchEnglishEdition","homePeriod","homeRecentPeriod","homeFilters","homeRecentReports","homeApproximate","homeShownProgress","homeRetainedProgress","homeArticleCountAll","homeArticleCountEdition","homeUnknownSourceLanguage","homeAboutEdition","homeUnseenUpdatedStories"];
 for(const locale of expected){
  for(const key of homeKeys){
   assert.ok(MESSAGE_KEYS.includes(key));
   const names=messageParameters(MESSAGES.en[key]);
   const input=Object.fromEntries(names.map(name=>[name,name==='language'?'東京':1234]));
   const output=t(locale,key,input);
   assert.ok(output.trim(),locale+':'+key);
   assert.doesNotMatch(output,/\{[a-zA-Z]+\}/u,locale+':'+key);
   if(names.some(name=>name!=='language'))assert.ok(output.includes(new Intl.NumberFormat(locale).format(1234)),locale+':'+key);
  }
  if(locale!=='en')assert.notEqual(MESSAGES[locale].homeNewsSourceLanguage,MESSAGES.en.homeNewsSourceLanguage,locale);
 }
 assert.equal(t('ro','homeTodayNews'),'Știrile de azi');
 assert.equal(t('ro','homeSourcesInLanguage',{language:'română'}),'Surse în română');
 assert.equal(t('ro','homeShownProgress',{visible:10,total:20}),'10 din 20 subiecte afișate');
 assert.equal(t('ja','homeRecentNews'),'最新ニュース');
 assert.match(t('ar','homeSourcesInLanguage',{language:'日本語'}),/\u2068日本語\u2069/u);
});

test('all shipped locales supply authored loading phases and update copy without an English fallback',()=>{
 const keys=["homeLoadingTitle","homeLoadingDescription","homeLoadingAnnouncement","homeSlowTitle","homeSlowDescription","homeErrorTitle","homeErrorDescription","homeErrorAnnouncement","homeShowUpdates","homeMoreReportsAvailable"];
 for(const locale of expected)for(const key of keys){
  assert.ok(MESSAGE_KEYS.includes(key));
  assert.ok(t(locale,key).trim());
  if(locale!=='en')assert.notEqual(t(locale,key),t('en',key),locale+':'+key);
 }
 assert.equal(t('ro','homeShowUpdates'),'Arată noutățile');
 assert.equal(t('ja','homeSlowTitle'),'接続中です。');
});

test('all 30 locales author complete original-source stream and coverage messages',()=>{
 const keys=["homeRetainedLinksExpired","homeRetainedReading","homeEmptyTodayEdition","homeEmptyRecentEdition","homeEmptyTodayAll","homeEmptyRecentAll","homeNationalNotConnectedHint","homeReadingLimit","homeNewReading","homeExpiredContinuation","homeContinueUnseen","homeFindingUnseen","homeRetryLoading","homeFindUnseen","homeManualContinuation","homeContinuationError","homeReadingExhausted","homeCheckNewStories","homeCoverageBreakdown","homeNoVerifiedLocal","homeNationalNotConnected","homeNationalNoEligible"];
 for(const locale of expected)for(const key of keys){
  assert.ok(MESSAGE_KEYS.includes(key));
  const params=Object.fromEntries(messageParameters(MESSAGES.en[key]).map(name=>[name,['count','national','local','international'].includes(name)?1234:name==='recent'?t(locale,'homeRecentPeriod'):'東京']));
  const message=t(locale,key,params);
  assert.ok(message.trim(),locale+':'+key);
  assert.doesNotMatch(message,/\{[a-zA-Z]+\}/u);
  if(locale!=='en')assert.notEqual(MESSAGES[locale][key],MESSAGES.en[key],locale+':'+key);
  if(Object.values(params).includes(1234))assert.ok(message.includes(new Intl.NumberFormat(locale).format(1234)),locale+':'+key);
  if(Object.values(params).includes('東京'))assert.ok(message.includes('東京'),locale+':'+key);
 }
 assert.equal(t('ro','homeNewReading'),'Începe o lectură nouă');
 assert.match(t('ar','homeNationalNotConnected',{country:'東京'}),/\u2068東京\u2069/u);
});

test('all 30 locales author complete edition details, updates and location messages',()=>{
 const keys=["homeEditionGenerated","homeEditionGrouping","homeEditionEmptyAll","homeEditionEmptyLanguage","homeRefreshRetained","homeLocalReadingCount","homeLocalChecking","homeLocalSupporting","homeLocalCoverageBelow","homeUpdateCount","homeUpdateAdded","homeUpdateChanged","homeUpdateRemoved","homeUpdateLocal","homeUpdateApplyHint","homeLocationCity","homeLocationEstimated","homeLocationSaved","homeLocationSelected"];
 for(const locale of expected)for(const key of keys){
  assert.ok(MESSAGE_KEYS.includes(key));
  const params=Object.fromEntries(messageParameters(MESSAGES.en[key]).map(name=>[name,name==='count'?1234:name==='action'?t(locale,'homeShowUpdates'):name==='time'?'18:32':name==='city'?'東京':'日本']));
  const message=t(locale,key,params);
  assert.ok(message.trim(),locale+':'+key);
  assert.doesNotMatch(message,/\{[a-zA-Z]+\}/u);
  if(locale!=='en')assert.notEqual(MESSAGES[locale][key],MESSAGES.en[key],locale+':'+key);
  if(Object.values(params).includes(1234))assert.ok(message.includes(new Intl.NumberFormat(locale).format(1234)),locale+':'+key);
  if(key==='homeLocationCity')assert.ok(message.includes('東京')&&message.includes('日本'),locale+':'+key);
 }
 assert.equal(t('ro','homeUpdateCount',{count:2}),'Actualizări disponibile: 2');
 assert.match(t('ar','homeLocationCity',{city:'東京',country:'日本'}),/\u2068東京\u2069.*\u2068日本\u2069/u);
});

test('all-source scope uses concise source terminology without claiming universal languages',()=>{
 for(const {code} of LOCALES){
  const all=t(code,'homeOriginalSources');
  assert.equal(t(code,'homeAllSourceLanguages'),all,code);
  assert.ok(all.trim()&&!all.includes(' · '),code);
 }
 assert.equal(t('ro','homeOriginalSources'),'Toate sursele');
 assert.equal(t('en','homeOriginalSources'),'All sources');
});

test('every explicit reader language survives travel and the automatic country language wins over unrelated browser preferences',()=>{
  const url='https://www.dlkt.info/?city=1850147&country=JP#reading';
  for(const locale of expected)for(const [countryCode,automatic] of [['RO','ro'],['DE','de'],['FR','fr'],['JP','ja'],['US','en']]){
    assert.equal(resolveLocale(url,[locale],{countryCode}),automatic,locale+':'+countryCode);
    assert.equal(resolveLocale(url,['zz-ZZ',locale,'en'],{countryCode}),automatic,'automatic '+locale+':'+countryCode);
    assert.equal(resolveLocale(url,['en'],{manualLocale:locale,countryCode}),locale,'manual '+locale+':'+countryCode);
  }
  assert.equal(resolveLocale(url,['de-DE','fr-CA'],{countryCode:'CA'}),'fr');
  assert.equal(resolveLocale(url,['zh-Hant-HK','en'],{countryCode:'CN'}),'zh-Hans');
});

test('unavailable country or browser data uses the next available language source',()=>{
  assert.equal(resolveLocale(null,[],{countryCode:'RO'}),'ro');
  assert.equal(resolveLocale(null,['zz-ZZ'],{countryCode:'JP'}),'ja');
  assert.equal(resolveLocale(null,['zz-ZZ'],{countryCode:'EE'}),'en');
  assert.equal(resolveLocale(null,['zz-ZZ'],{countryCode:'XX'}),'en');
});


test('each configured reading language can be selected by supported IP geography',()=>{
  const cases=[
    ['en','US'],['ro','RO'],['fr','FR'],['es','ES'],['pt','PT'],['de','DE'],['it','IT'],['nl','NL'],['pl','PL'],['tr','TR'],
    ['ru','RU'],['uk','UA'],['ar','EG'],['he','IL'],['fa','IR'],['ur','PK'],['hi','IN'],['bn','BD'],['zh-Hans','CN'],['zh-Hant','TW'],
    ['ja','JP'],['ko','KR'],['id','ID'],['ms','MY'],['vi','VN'],['th','TH'],['sw','TZ'],['ta','IN','TN'],['te','IN','AP'],['fil','PH'],
  ];
  assert.deepEqual(cases.map(([locale])=>locale),expected);
  for(const [locale,countryCode,languageRegion] of cases){
    const browser=locale==='ja'?'de-DE':'ja-JP';
    assert.equal(resolveLocale('https://www.dlkt.info/',[browser],{countryCode,languageRegion}),locale,countryCode);
  }
});
