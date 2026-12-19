import test from 'node:test';
import assert from 'node:assert/strict';
import {newsEventTier,newsSourceEventTier,resolveCatalogCity,pageItemEventTier} from '../.build/src/iceo/news-event-geography.js';
import {groupNewsStories} from '../.build/src/iceo/news-story.js';
import {newsCard} from '../.build/src/local/service.js';
import {findCity,unambiguousEventCity,eventCityProof} from '../.build/src/local/cities.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {article,local,hash} from './fixtures/news-corpus.mjs';

const city=findCity('683506'),oxford='Counter-terrorism police investigate posting of suspicious package to Oxfordshire barracks';
const global=(title,extra={})=>({kind:'global',card:{...article(54),title,...extra}});
const witnessIdentifies=(witness,name)=>witness?.version==='event-city-identity-1'&&witness.places.some(proof=>proof.candidates.some(candidate=>candidate[1]===name));
const cityTier=(title,extra)=>newsSourceEventTier(global(title,extra),city,'RO');

test('an incident explicitly located by the original uses the city across four European languages',()=>{
 for(const title of ['Incendio en Bucarest','Incendio a Bucarest','Incendie à Bucarest','Brand in Bukarest',
    'Terremoto en Bucarest','Alluvione a Bucarest','Inondation à Bucarest','Erdbeben in Bukarest']){
  assert.equal(cityTier(title),'local',title);
 }
 for(const title of ['Terremoto en Rumanía','Alluvione in Romania','Inondation en Roumanie','Erdbeben in Rumänien']){
  assert.equal(cityTier(title),'national',title);
 }
 for(const title of ['Lectores en Bucarest siguen un incendio en Madrid','I turisti a Bucarest seguono un incendio a Roma',
    'Des témoins à Bucarest commentent un incendie à Paris','Zuschauer in Bukarest verfolgen einen Brand in Berlin',
    'La prensa de Bucarest informa de un terremoto en Madrid','Incendio en la sede de la empresa Bucarest',
    'Un brand italiano a Bucarest presenta la collezione','Fire near Bucharest','Fire outside Bucharest','Incendiu lângă București']){
  assert.equal(cityTier(title),'international',title);
 }
 const paris=findCity('2988507');
 assert.equal(newsSourceEventTier(global('Incendio en Paris, Texas'),paris,'FR'),'international');
});

test('one directly located development works across publishers and reading languages',()=>{
 for(const title of ['Hospital reopens in Bucharest','Floods hit Bucharest','VIDEO | Incendiu în București','Bucharest City Council approves new road repairs']){
  assert.equal(cityTier(title), 'local', title);
 }
 for(const title of ['Romania adopts new hospital rules','Storms hit Romania','Inundații în România','Raport despre justiția din România: cum stau salariile magistraților','Instituții medicale din România primesc echipamente']){
  assert.equal(cityTier(title),'national',title);
 }
 assert.equal(newsSourceEventTier(global('Floods hit Romania'),null,'RO'),'national');
 assert.equal(cityTier('City elections in Oxfordshire | Bucharest Gazette',{publisher:'Bucharest Gazette'}),'international');
 assert.equal(cityTier('VIDEO | Hospital reopens in Bucharest — Reuters'),'local');
});

test('complete Portuguese statutory and regulatory decisions bind the named country rather than the DW edition or reader',async()=>{
 const {resolveSourceGeography}=await import('../.build/src/iceo/news-event-geography.js');
 const {resolveSourceGeography:browserResolve}=await import('../public/news-event-geography.js');
 const {eventCountryCode}=await import('../.build/src/explore/event-city-identity.js');
 const {NewsPageService}=await import('../.build/src/iceo/news-page.js');
 const {validNewsPage,validNewsGlobalCard}=await import('../.build/src/iceo/news-page-contracts.js');
 const {validNewsPage:browserValidate}=await import('../public/news-page-contracts.js');
 const {sourceLanguage}=await import('../.build/src/iceo/news-sources.js');
 const {LOCALES}=await import('../.build/src/i18n/locale.js');
 const {epoch,CorpusMemoryStore,NOW}=await import('./fixtures/news-corpus.mjs');
 // Verified, title-only originals in production corpus revision 16957,
 // 2026-12-19, DW Portuguese edition. Use fixtures with stable test dates.
 const examples=[
  ['Alemanha amplia poderes de agências de espionagem','DE'],
  ['França explicita em lei que sexo não é obrigação conjugal','FR'],
  ['EUA aprovam exame de sangue para detectar câncer, apesar de dúvidas sobre eficácia','US'],
  ['Portugal reforça os poderes dos serviços de segurança','PT'],
  ['Brasil estabelece em lei que o acesso ao ensino é um direito fundamental','BR'],
  ['Estados Unidos autorizam teste de sangue para detectar doenças','US'],
 ];
 assert.equal(new Intl.DisplayNames(['pt'],{type:'region',style:'short'}).of('US'),'EUA');
 assert.equal(eventCountryCode('EUA'),null);assert.equal(eventCountryCode('eua'),null);
 const cards=examples.map(([title],index)=>{
  const card={...article(47270+index,{language:'pt-br'}),title};card.contentHash=hash(cardContent(card));
  assert.ok(validNewsGlobalCard(card,NOW+1000));assert.equal(sourceLanguage(card),'pt-BR');
  return card;
 });
 for(const [index,[title,country]] of examples.entries()){
  const source={kind:'global',card:cards[index]};
  for(const resolve of [resolveSourceGeography,browserResolve]){
   assert.deepEqual(resolve(source,null,country,undefined,eventCityProof),{tier:'national',witness:null},title);
   assert.deepEqual(resolve(source,null,country==='DE'?'FR':'DE',undefined,eventCityProof),{tier:'international',witness:null},title);
  }
  assert.equal(newsSourceEventTier(source,null,country),'national',title);
 }
 for(const [title,at] of [
  ['Portugal e França ampliam poderes de agências de espionagem','PT'],
  ['Portugal amplia poderes de agências de inteligência em França','PT'],
  ['Portugal amplia poderes de agências de inteligência em França','FR'],
  ['Portugal não amplia poderes de agências de inteligência','PT'],
  ['Portugal poderia ampliar poderes de agências de inteligência','PT'],
  ['Portugal amplia poderes de agências de inteligência?','PT'],
  ['Geórgia amplia poderes de agências de espionagem','GE'],
  ['Lisboa amplia poderes de agências de espionagem','PT'],
  ['Eua aprovam exame de sangue para detectar câncer','US'],
  ['Fire in EUA','US'],
  ['The average pay in EUA rose by 2%','US'],
  ['France 24: Portugal amplia poderes de agências de espionagem','PT'],
  ['França explicita em lei que sexo não é obrigação conjugal; país revoga norma','FR'],
 ]){
  const source=global(title);
  for(const resolve of [resolveSourceGeography,browserResolve])assert.equal(resolve(source,null,at,undefined,eventCityProof).tier,'international',title);
 }
 const paris=findCity('2988507'),service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),'portuguese-country-decision-test-key-123456789012345678901234567890',()=>NOW+1000);
 let order;
 for(const {code:language} of LOCALES){
  const page=await service.read({language,sourceScope:'all',geographicHome:true,cityId:paris.id,countryCode:'FR',filter:'all',cursor:null});
  assert.deepEqual(page.coverage,{local:0,national:1,international:cards.length-1},language);
  assert.equal(page.items[0].card.title,examples[1][0],language);
  assert.ok(validNewsPage(page,NOW+1000,paris),language);assert.ok(browserValidate(page,NOW+1000,paris),language);
  const keys=page.items.map(item=>item.key);if(order)assert.deepEqual(keys,order,language);else order=keys;
 }
});

test('a complete, directly located incident recognizes exact country names in every supported locale',async()=>{
 const {LOCALES}=await import('../.build/src/i18n/locale.js');
 const {newsSourceEventTier:publicTier}=await import('../public/news-event-geography.js');
 // A controlled original with an already supported incident construction and
 // an explicit CLDR label exercises the shared place resolver, not translation.
 // No free-text mention, publisher or selected reading language is evidence.
 assert.equal(LOCALES.length,30);
 for(const {code:locale} of LOCALES){
  const display=new Intl.DisplayNames([locale],{type:'region',fallback:'none'});
  for(const [country,foreign] of [['NL','JP'],['FI','BR'],['BR','KR']]){
   const label=display.of(country);
   assert.ok(label&&label!==country,locale+':'+country);
   const source=global('Fire in '+label,{publisher:'Reuters'});
   assert.equal(newsSourceEventTier(source,null,country),'national',locale+':'+label);
   assert.equal(publicTier(source,null,country),'national',locale+':'+label);
   assert.equal(newsSourceEventTier(source,null,foreign),'international',locale+':foreign');
  }
 }
 for(const title of ['Fire near Nederland','Fire outside Nederland','Fire in Nederland, Germany',
  'Fire in Nederland and Germany','Readers in Nederland discuss a fire in London',
  'Storm in London — Nederland Chronicle','Floods hit Nederland, Germany','Fire in Nederland?']){
  const source=global(title,{publisher:'Nederland Chronicle'});
  assert.equal(newsSourceEventTier(source,null,'NL'),'international',title);
  assert.equal(publicTier(source,null,'NL'),'international',title);
 }
 assert.equal(newsSourceEventTier(global('Fire in Suomi?'),null,'FI'),'international');
 assert.equal(publicTier(global('Fire in Suomi？'),null,'FI'),'international');
 assert.equal(newsSourceEventTier(global('Fire in Georgia'),null,'GE'),'international');
 assert.equal(newsSourceEventTier(global('Fire in Paris, Texas'),findCity('2988507'),'FR'),'international');
 assert.equal(newsSourceEventTier(global('Fire in Singapore'),findCity('1880252'),'SG'),'local');
});

test('exact localized incident places participate in canonical geographic packages without a false city result',async()=>{
 const {NewsPageService}=await import('../.build/src/iceo/news-page.js');
 const {validNewsPage}=await import('../.build/src/iceo/news-page-contracts.js');
 const {validNewsPage:publicValidate}=await import('../public/news-page-contracts.js');
 const {epoch,CorpusMemoryStore,NOW}=await import('./fixtures/news-corpus.mjs');
 const home=findCity('2759794'); // Amsterdam, Netherlands
 assert.equal(home.countryCode,'NL');
 // Amsterdam names two global catalog IDs (Netherlands and New York, USA).
 // Keep the intended local fixture with an explicit original qualifier, and
 // verify that the unqualified homonym is no longer assigned by reader location.
 const titles=['Fire in Nederland','Storm near Nederland','Earthquake in Nederland, Germany','Floods hit Amsterdam, Netherlands','Floods hit Amsterdam'];
 const cards=titles.map((title,index)=>{
  const card={...article(47200+index),title};card.contentHash=hash(cardContent(card));return card;
 });
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),'country-label-test-writer-key-123456789012345678901234567890',()=>NOW+1000);
 for(const language of ['ro','ja','nl']){
  const query={language,sourceScope:'all',geographicHome:true,filter:'all',cityId:home.id,countryCode:'NL',cursor:null};
  const page=await service.read(query);
  assert.deepEqual(page.coverage,{local:1,national:1,international:3},language);
  assert.equal(pageItemEventTier(page.items.find(item=>item.card.title===titles[4]),home,'NL'),'international');
  assert.ok(validNewsPage(page,NOW+1000,home),language);
  assert.ok(publicValidate(page,NOW+1000,home),language);
  const order=page.items.map(item=>item.card.title);
  assert.ok(order.indexOf(titles[3])>=0&&order.indexOf(titles[0])>order.indexOf(titles[3]),language);
 }
});

test('a transit launch or an excavation explicitly locates the reported development',()=>{
 const launch='STB lansează două autobuze tematice de Crăciun în București. Traseele și programul curselor';
 const discovery='Gold-covered wreaths discovered in lavish 2,200-year-old burial mound the length of a football field in Romania';
 assert.equal(cityTier(launch),'local');
 assert.equal(cityTier(discovery),'national');
 assert.equal(cityTier('Ancient coins unearthed at a Roman site in Romania'),'national');
 for(const title of [
  'STB lansează două autobuze în Londra. Cititorii din București urmăresc cursa',
  'STB lansează un sondaj despre autobuzele din București',
  'Wreaths discovered in a burial mound in France will be exhibited in Romania',
  'Visitors from Romania examine ancient coins unearthed at a Roman site in France',
  'Researchers in Romania examine coins unearthed at a Roman site abroad',
  'Photos of a burial mound the length of a football field in Romania',
  'Ancient coins unearthed at a Roman site near Bucharest',
 ])assert.equal(cityTier(title),'international',title);
});

test('transport and archaeological events use the same rules across city and country editions',()=>{
 for(const [id,code,title] of [
  ['2253354','SN','La ville lance deux nouvelles lignes de bus à Dakar'],
  ['3688689','CO','La ciudad inaugura dos rutas de autobús en Bogotá'],
  ['1850147','JP','Operator launches new bus routes in Tokyo'],
  ['6167865','CA','Ancient coins unearthed at a Roman site in Toronto'],
  ['2147714','AU','Operatorul lansează două autobuze speciale de sărbători în Sydney'],
 ])assert.equal(newsSourceEventTier(global(title),findCity(id),code),'local',title);
 for(const [code,title] of [['JP','Coins unearthed at an ancient site in Japan'],['KE','Coins discovered in a royal tomb in Kenya'],['AU','Coins unearthed at a historic site in Australia']])
  assert.equal(newsSourceEventTier(global(title),null,code),'national',title);
 const paris=findCity('2988507'),dakar=findCity('2253354');
 assert.equal(newsSourceEventTier(global('Coins unearthed at a Roman site in Paris, Texas'),paris,'FR'),'international');
 assert.equal(newsSourceEventTier(global('La ville inaugure une ligne de bus à Lyon — Dakar Gazette',{publisher:'Dakar Gazette'}),dakar,'SN'),'international');
 assert.equal(newsSourceEventTier(global('Minister in Dakar comments on “coins discovered in an ancient tomb in France”'),dakar,'SN'),'international');
});

test('a named court decision follows the judicial jurisdiction across country editions',()=>{
 const location=(title,code)=>newsSourceEventTier(global(title),null,code);
 for(const [title,at,partner] of [
  ['Kenya court declares $2.5bn US health deal unconstitutional','KE','US'],
  ['Mahakama kuu nchini Kenya yabatilisha mkataba wa afya kati ya nchi hiyo na Marekani','KE','US'],
  ['Mahakama kuu nchini Tanzania imebatilisha mkataba na Kenya','TZ','KE'],
  ["Japan’s Supreme Court overturns ruling on trade agreement with Canada",'JP','CA'],
  ['The High Court of Kenya declares the US agreement unconstitutional','KE','US'],
  ['La Cour suprême du Canada annule un accord avec le Sénégal','CA','SN'],
  ['El tribunal constitucional de España anula un acuerdo con Colombia','ES','CO'],
 ]){assert.equal(location(title,at),'national',title);assert.equal(location(title,partner),'international',title);}
 for(const title of [
  "Kenya-US health deal: Court rules Trump's $2.5bn health agreement unconstitutional",
  'Kenya-US court rules on a medicine contract','Anonymous critic quotes “Kenya court declares deal void”',
  'Court rules on the Kenya deal — Kenya Daily','Kenya court considers a future challenge',
 ])assert.equal(location(title,'KE'),'international',title);
 assert.equal(location('Georgia court rules on prison conditions','GE'),'international');
});

test('measured rain and temperature identify the reporting place, regardless of publisher or language',()=>{
 const tokyo='Tokyo înregistrează în 2026 cele mai multe precipitații de la începutul măsurătorilor. A plouat 37 de zile non-stop';
 const record=(title,id,code)=>newsSourceEventTier(global(title),findCity(id),code);
 for(const [title,id,code] of [
  [tokyo,'1850147','JP'],
  ['Delhi Records 913.1 mm Of Rainfall This Monsoon, 56% Above Normal','1273294','IN'],
  ['Dakar enregistre 85 mm de pluie en trois jours','2253354','SN'],
  ['Bogotá registra 40 mm de lluvia','3688689','CO'],
  ['São Paulo registra 36,2 °C nesta tarde','3448439','BR'],
  ['Berlin verzeichnet 44 mm Niederschlag','2950159','DE'],
 ])assert.equal(record(title,id,code),'local',title);
 assert.equal(record(tokyo,'683506','RO'),'international');
 for(const title of [
  'Tokyo Chronicle records 180 mm of rain','Researchers in Tokyo recorded 180 mm of rain',
  'Tokyo records rainfall forecasts for Singapore','Tokyo records its highest rainfall forecast',
  'Tokyo records 180 mm of rain in a simulation','Tokyo records 37 days of protests',
  'Tokyo records 180 mm of rain in Osaka','Tokyo records a concert during record rainfall',
  'Analysts discuss “Tokyo records 180 mm of rain”','A storm in Osaka — Tokyo Chronicle',
 ])assert.equal(record(title,'1850147','JP'),'international',title);
 assert.equal(record('Paris, Texas records 180 mm of rainfall','2988507','FR'),'international');
 assert.equal(record('Paris records 180 mm of rainfall in Texas','2988507','FR'),'international');
});

test('publisher provenance, people, attribution, missing location and commentary cannot establish the event place',()=>{
 for(const title of [oxford,'Foreign minister in Bucharest comments on Oxfordshire attack','Fire in Oxfordshire alarms tourists from Romania','Spectators in Bucharest watch a live stream of a fire in London','Floods in Oxfordshire prompt messages of support in Bucharest',
  'Bucharest mentioned in an interview','Travel book recalls Bucharest','Raport extern, potrivit unui raport din România']){
  assert.equal(cityTier(title,{publisher:'Romanian Daily',sourceUrl:'https://example.ro/domestic/article',summary:'A hospital reopens in Bucharest.'}),'international',title);
 }
 assert.equal(newsSourceEventTier(global('Quake hits Paris Hilton in fictional drama'),findCity('2988507'),'FR'),'international');
 assert.equal(newsSourceEventTier(global('Schools reopen in Paris, Texas'),findCity('2988507'),'FR'),'international');
 assert.equal(newsSourceEventTier(global('Storms hit Rome'),city,'IT'),'international');
 assert.equal(newsSourceEventTier(global('Floods hit Bucharest'),null,null),'international');
});

test('a location in the excerpt requires matching article-specific evidence',()=>{
 const source=global('State of emergency declared',{summary:'Floods hit Bucharest; the rivers are rising.'});
 assert.equal(newsSourceEventTier(source,city,'RO'),'international');
 source.card.articleSubject={articleUrl:source.card.sourceUrl,basis:'publisher-jsonld',keywords:['Bucharest'],sections:[]};
 assert.equal(newsSourceEventTier(source,city,'RO'),'local');
 source.card.articleSubject.articleUrl='https://example.com/different-story';
 assert.equal(newsSourceEventTier(source,city,'RO'),'international');
});

test('group geography considers every verified original and level order is independent of lead',()=>{
 const here=local(1),source={kind:'local',card:newsCard(here.snapshot.articles[0],here.city)},abroad=global(oxford);
 const domestic=global('Floods hit Romania');
 for(const sources of [[abroad,domestic,source],[source,abroad,domestic]]){
  assert.equal(newsEventTier(sources,city,'RO'),'local');
  assert.equal(newsEventTier(sources,null,'RO'),'national');
  assert.equal(newsEventTier(sources,null,'FR'),'international');
 }
 assert.equal(newsEventTier([abroad,domestic],city,'RO'),'national');
 assert.equal(newsEventTier([abroad],city,'RO'),'international');
});

test('a compatible canonical original can use its verified city evidence exactly once in v3',()=>{
 const here=local(1),localCard=newsCard(here.snapshot.articles[0],here.city);
 const localRow={kind:'local',key:'local:'+localCard.id,category:null,card:localCard};
 const card={...article(54),title:localCard.title,sourceUrl:localCard.sourceUrl,identity:localCard.sourceUrl,publisher:localCard.publisher,date:localCard.news.publishedAt};
 card.id=hash(card.sourceUrl).slice(0,24);card.contentHash=hash(cardContent(card));
 const row={kind:'global',key:'article:'+card.id,category:null,card};
 const previous=groupNewsStories([row,localRow]),current=groupNewsStories([row,localRow],true);
 assert.equal(previous.length,1);assert.equal(previous[0].primary.kind,'global');
 assert.equal(current[0].storyKey,previous[0].storyKey);assert.equal(current[0].sources.length,1);
 assert.equal(current[0].primary.card,localCard);assert.equal(current[0].sources[0].card.sourceUrl,card.sourceUrl);
 const conflicting={...localRow,card:{...localCard,title:'A different corrected report'}};
 assert.equal(groupNewsStories([row,localRow,conflicting],true)[0].primary.kind,'global');
});

test('an explicit neighborhood needs both the event location and the selected city',()=>{
 const tier=(title,area='Drumul Taberei')=>newsSourceEventTier(global(title),city,'RO',area);
 const localPlace='Incendiu în cartierul Drumul Taberei din București';
 assert.equal(tier(localPlace),'neighborhood');
 assert.equal(tier(localPlace,'Pajura'),'local');
 assert.equal(cityTier(localPlace),'local','the reader who only knows the city starts there');
 assert.equal(tier('Fire in Drumul Taberei, London'),'international');
 assert.equal(tier('Bucharest: Fire in London'),'international','dateline alone is not an event');
 assert.equal(tier('Floods in London worry tourists from Drumul Taberei, Bucharest'),'international');
 assert.equal(tier('Spitalul se redeschide în București'),'local');
 assert.equal(tier('Storms hit Romania'),'national');
 assert.equal(newsSourceEventTier(global(localPlace),null,'RO','Drumul Taberei'),'international');
});

test('a local outlet covering another city cannot lend its home city to the event',()=>{
 const here=local(1),stored=here.snapshot.articles[0];
 const report=(title,geoAnchors)=>({kind:'local',card:newsCard({...stored,title,geoAnchors},here.city)});
 assert.equal(newsSourceEventTier(report('Fire in London alarms tourists from Bucharest',['Bucharest']),city,'RO'),'international');
 assert.equal(newsSourceEventTier(report('Incendiu în Drumul Taberei',['Drumul Taberei']),city,'RO','Drumul Taberei'),'neighborhood');
 assert.equal(newsSourceEventTier(report('Incendiu în Drumul Taberei',['Drumul Taberei']),city,'RO'),'local');
 assert.equal(newsSourceEventTier(report('Incendiu în Drumul Taberei, London',['Drumul Taberei']),city,'RO','Drumul Taberei'),'international');
});

test('the public page binds the four package levels, their counts and its cursor to the selected area',async()=>{
 const {NewsPageService}=await import('../.build/src/iceo/news-page.js');
 const {validNewsPage,geographicPackageTiers}=await import('../.build/src/iceo/news-page-contracts.js');
 const {epoch,CorpusMemoryStore,NOW}=await import('./fixtures/news-corpus.mjs');
 const report=(id,title)=>{
  const card={...article(id),title};
  card.contentHash=hash(cardContent(card));return card;
 };
 const records=[report(1,'Incendiu în cartierul Drumul Taberei din București'),report(2,'Spitalul se redeschide în București'),
  report(3,'Storms hit Romania'),...Array.from({length:22},(_,i)=>article(10+i))];
 const service=new NewsPageService(new CorpusMemoryStore([epoch(records)]),'test-only-news-cursor-writer-123456789012345678901234567890',()=>NOW+1000);
 const query={language:'ro',sourceScope:'all',geographicHome:true,filter:'all',cityId:city.id,cityConfirmed:true,countryCode:'RO',cursor:null};
 const neighborhood='Drumul Taberei';
 const first=await service.read({...query,neighborhood});
 assert.deepEqual(first.coverage,{neighborhood:1,local:1,national:1,international:22});
 assert.equal(first.items[0].card.title,records[0].title);
 assert.equal(first.neighborhood,neighborhood);assert.ok(first.nextCursor);
 assert.ok(validNewsPage(first,NOW+1000,city));
 assert.equal(validNewsPage({...first,neighborhood:'Pajura'},NOW+1000,city),false);
 const slots=[...geographicPackageTiers(first.geographicPackages)];
 assert.deepEqual([...new Set(slots)],['neighborhood','local','national','international']);
 await assert.rejects(service.read({...query,neighborhood:'Pajura',cursor:first.nextCursor}),/NEWS_CONTEXT_MISMATCH/);
 await assert.rejects(service.read({...query,cursor:first.nextCursor}),/NEWS_CONTEXT_MISMATCH/);
 // A previously issued geographic cursor must not resume a differently classified edition.
 const {createHmac}=await import('node:crypto');
 const previous=JSON.parse(Buffer.from(first.nextCursor.split('.')[0],'base64url').toString('utf8'));
 const fixtureKey=createHmac('sha256','test-only-news-cursor-writer-123456789012345678901234567890').update('dlkt-info/news-page/cursor-key/v1').digest();
 for(const orderVersion of ['dlkt-home-diversity-20261208-r30','dlkt-home-diversity-20261215-r30-geo9','dlkt-home-diversity-20261216-r30-geo10','dlkt-home-diversity-20261216-r30-geo11','dlkt-home-diversity-20261216-r30-geo12']){
  const encoded=Buffer.from(JSON.stringify({...previous,orderVersion}),'utf8').toString('base64url');
  const previousCursor=encoded+'.'+createHmac('sha256',fixtureKey).update('dlkt-info/news-page/cursor/v1:'+encoded).digest('base64url');
  await assert.rejects(service.read({...query,neighborhood,cursor:previousCursor}),/NEWS_EDITION_EXPIRED/);
 }
 const continuation=await service.read({...query,neighborhood,cursor:first.nextCursor});
 assert.equal(continuation.neighborhood,neighborhood);assert.ok(validNewsPage(continuation,NOW+1000,city));
 const estimated=await service.read({...query,cityConfirmed:false});
 assert.deepEqual(estimated.coverage,{local:2,national:1,international:22});
 assert.equal('neighborhood' in estimated.geographicPackages,false);
 await assert.rejects(service.read({...query,cityConfirmed:false,neighborhood}),/NEWS_PAGE_QUERY_INVALID/);
});

test('a host or title alone cannot certify a complete Romanian reading',async()=>{
 const {completeNativeOriginal}=await import('../.build/src/iceo/news-original-language.js');
 const en='The council approved a new budget for the schools.';
 const ro='Ședința consiliului începe luni dimineață.';
 const source=(title,summary)=>global(title,{sourceUrl:'https://hotnews.ro/controlled-story-12123',summary});
 for(const [title,summary] of [[en,en],[ro,en],[en,ro],[ro,ro],[ro,undefined]]){
  assert.equal(completeNativeOriginal(source(title,summary),'ro'),false);
 }
 assert.equal(completeNativeOriginal(source(ro,'Primăria va publica mâine toate documentele aprobate.'),'ro'),true);
});

test('the server locates an unambiguous third city and the reader verifies the national story against its original',async()=>{
 const {unambiguousEventCity}=await import('../.build/src/local/cities.js');
 const {NewsPageService,parseNewsPageRequest}=await import('../.build/src/iceo/news-page.js');
 const {validNewsPage}=await import('../.build/src/iceo/news-page-contracts.js');
 const {NewsContinuation}=await import('../.build/src/iceo/news-continuation.js');
 const {epoch,CorpusMemoryStore,NOW}=await import('./fixtures/news-corpus.mjs');
 const make=(id,title)=>{
  const card={...article(id,{published:NOW-1000*id}),title};
  card.contentHash=hash(cardContent(card));return card;
 };
 assert.equal(unambiguousEventCity('Lyon')?.countryCode,'FR');
 assert.equal(unambiguousEventCity('Alexandria'),null);
 const cards=[
  make(1,'Incident bulletin CVE-2026-49051'),
  make(2,'Incendiu la Craiova: comunicat CVE-2026-49051'),
  make(3,'Incendiu la Cluj-Napoca'),
  make(4,'Incendiu la Alexandria'),
  make(5,'Incendiu la Cluj-Napoca, Texas'),
  make(6,'Locuitorii din Craiova urmăresc un incendiu la Madrid')
 ];
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),'test-only-catalog-city-global-writer-123456789012345678901234567890',()=>NOW+1000);
 const context={language:'ro',sourceScope:'all',geographicHome:true,filter:'all',cityId:city.id,countryCode:city.countryCode,city,period:'recent'};
 let page;
 const model=new NewsContinuation(async url=>{
  page=await service.read(parseNewsPageRequest(url));
  return new Response(JSON.stringify(page),{headers:{'content-type':'application/json'}});
 },()=>NOW+1000);
 await model.start(context);
 assert.equal(model.view().error,null);assert.ok(validNewsPage(page,NOW+1000,city));
 assert.deepEqual(page.coverage,{local:0,national:2,international:3});
 const group=page.items.find(i=>i.story);
 assert.equal(group.story.sourceTotal,2);assert.equal(witnessIdentifies(group.catalogCity,'Craiova'),true);
 assert.equal(group.catalogCity.sourceId,cards[1].id);
 const standalone=page.items.find(i=>i.card.id===cards[2].id);assert.equal(witnessIdentifies(standalone.catalogCity,'Cluj-Napoca'),true);
 assert.ok(model.view().items.some(i=>i.key===standalone.key));
 const proof=standalone.catalogCity.places[0];
 for(const changed of [{places:[{...proof,candidates:proof.candidates.map(c=>[c[0],c[1],'IT',c[3],c[4]])}]},{places:[{...proof,label:'timisoara'}]},{revision:'0'.repeat(64)},{sourceId:cards[0].id},{places:[{...proof,candidates:proof.candidates.map(c=>[city.id,...c.slice(1)])}]}]){
  const items=page.items.map(i=>i===standalone?{...i,catalogCity:{...i.catalogCity,...changed}}:i);
  assert.equal(validNewsPage({...page,items},NOW+1000,city),false);
 }
});

test('independent native field receipts bind real text, its selected source, locale and exact revision',async()=>{
 const {nativeOriginalFields}=await import('../.build/src/iceo/news-original-language.js');
 const {confirmedReadingFields}=await import('../.build/src/iceo/news-page-contracts.js');
 const title='Ședința consiliului începe luni dimineață.',summary='Primăria va publica mâine toate documentele aprobate.';
 const foreign='The council approved a new budget for the schools.';
 for(const [a,b,confirmed] of [[title,foreign,['title']],[foreign,summary,['summary']],[title,undefined,['title']],[title,title,['title']],[title,summary,['title','summary']],[foreign,undefined,[]]]){
  const original=global(a,{sourceUrl:'https://www.dw.com/en/controlled-story/a-70123451',summary:b});
  assert.deepEqual(nativeOriginalFields(original,'ro'),confirmed);
  const receipt=confirmed.length?{locale:'ro',sourceId:original.card.id,revision:original.card.contentHash,...(confirmed.length===1?{field:confirmed[0]}:{})}:null;
  const item={...original,nativeReading:receipt};
  assert.equal(confirmedReadingFields(item,original,'ro'),confirmed.length===2?'both':confirmed[0]??null);
  assert.equal(confirmedReadingFields(item,original,'de'),null);
  assert.equal(confirmedReadingFields(item,{...original,card:{...original.card,contentHash:'f'.repeat(64)}},'ro'),null);
  assert.equal(confirmedReadingFields({...original},original,'ro'),null,'old pages carry no independent field receipt');
 }
});

test('explicit parent country constrains a directly affected place across homonymous city and country editions',()=>{
 const richmondCA=findCity('6122085'),richmondUS=findCity('4781708'),cambridgeGB=findCity('2653941'),cambridgeUS=findCity('4931972'),nairobi=findCity('184745'),mombasa=findCity('186301');
 for(const [place,code] of [[richmondCA,'CA'],[richmondUS,'US'],[cambridgeGB,'GB'],[cambridgeUS,'US'],[nairobi,'KE'],[mombasa,'KE']]){
  assert.ok(place);assert.equal(place.countryCode,code);
 }
 const cases=[
  ['Floods hit Richmond, Canada',richmondUS,'US','international'],
  ['Floods hit Richmond, Canada',richmondCA,'CA','local'],
  ['Floods hit Richmond, United States',richmondCA,'CA','international'],
  ['Floods hit Richmond, United States',richmondUS,'US','local'],
  ['Floods hit Cambridge, United Kingdom',cambridgeUS,'US','international'],
  ['Floods hit Cambridge, United Kingdom',cambridgeGB,'GB','local'],
  ['Floods hit Cambridge (United States)',cambridgeGB,'GB','international'],
  ['Floods hit Cambridge (United States)',cambridgeUS,'US','local'],
  ['Public hospitals in Cambridge, United Kingdom',cambridgeUS,'US','international'],
  ['Public hospitals in Cambridge, United Kingdom',cambridgeGB,'GB','local'],
  ['Floods hit Nairobi, Kenya',nairobi,'KE','local'],
  ['Floods hit Nairobi, Kenya',mombasa,'KE','national'],
  ['Floods hit Nairobi, Kenya',null,'KE','national'],
  ['Floods hit Cambridge (United States)',null,'US','national'],
  ['Floods hit Cambridge (United States)',null,'GB','international'],
  ['Floods hit Nairobi, Kenya',null,'RO','international'],
  ['Floods hit Nairobi',nairobi,'KE','local'],
  ['Floods hit Kenya',nairobi,'KE','national'],
  ['Floods hit Kenya, damaging roads',nairobi,'KE','national'],
  ['Floods hit Bucharest, damaging homes',city,'RO','local'],
  ['Bucharest City Council approves, New rules follow',city,'RO','local'],
  ['Hospital reopens in Bucharest',city,'RO','local'],
  ['Floods hit Romania',city,'RO','national'],
  ['Fire in Oxfordshire',city,'RO','international'],
  ['Floods hit London',city,'RO','international'],
  ['Floods hit London, United Kingdom; storms hit Nairobi, Kenya',null,'KE','international'],
  ['Storms hit Nairobi, Kenya; floods hit London, United Kingdom',null,'KE','international'],
  ['Floods hit London, United Kingdom; storms hit Nairobi, Kenya',nairobi,'KE','international'],
  ['Public hospitals in Cambridge, United Kingdom; storms hit Nairobi, Kenya',null,'KE','international'],
  ['Hospital reopens; storms hit Nairobi, Kenya',null,'KE','national'],
  ['Floods hit Nairobi, Kenya; storms hit Mombasa, Kenya',null,'KE','national'],
  ['Hospital reopens; floods hit Bucharest',city,'RO','local'],
  ['Floods hit London, United Kingdom',null,'KE','international'],
  ['Floods hit Bucharest (VIDEO)',city,'RO','local'],
  ['Floods hit Bucharest, Thousands evacuated',city,'RO','local'],
  ['Floods hit Bucharest (PHOTO)',city,'RO','local'],
  ['Floods hit London; storms hit Nairobi, Kenya',null,'KE','international'],
  ['Storms hit Nairobi, Kenya; floods hit London',null,'KE','international'],
  ['Floods hit London; storms hit Nairobi, Kenya',nairobi,'KE','international'],
  ['Hospital reopens; floods hit Nairobi, Kenya',null,'KE','national'],
  ['Floods hit Richmond, Canada',richmondUS,'US','international'],
 ];
 for(const [title,place,code,expected] of cases){
  assert.equal(newsSourceEventTier(global(title),place,code),expected,`${title} / ${place?.id??'country'} / ${code}`);
 }
});

test('reporting clauses and editorial markers are not parent territories, but foreign qualifiers remain authoritative',()=>{
 const paris=findCity('2988507'),richmondUS=findCity('4781708'),richmondCA=findCity('6122085');
 const cases=[
  ["Fire in Bucharest, Mayor confirms closure",city,"RO","local"],
  ["Fire in Bucharest, Romania",city,"RO","local"],
  ["Fire in Bucharest, Hungary",city,"RO","international"],
  ["Fire in Bucharest, Officials confirm closure",city,"RO","local"],
  ["Fire in Bucharest, Reuters reports",city,"RO","local"],
  ["Fire in Bucharest, another fire in Rome",city,"RO","international"],
  ["Incendiu în București, Primarul confirmă",city,"RO","local"],
  ["Incendiu în București, România",city,"RO","local"],
  ["Fire in Bucharest",city,"RO","local"],
  ["Fire in Bucharest (VIDEO)",city,"RO","local"],
  ["Incendiu în București (FOTO)",city,"RO","local"],
  ["Fire in Paris, Texas",paris,"FR","international"],
  ["Fire in Richmond, Canada",richmondUS,"US","international"],
  ["Fire in Richmond, Canada",richmondCA,"CA","local"],
  ["Fire in Bucharest, Texas mayor confirms closure",city,"RO","international"],
  ["Fire in Bucharest (Hungary)",city,"RO","international"],
  ["Fire in Bucharest, Mayor confirms closure; fire in Rome",city,"RO","international"],
  ["Fire in Bucharest, Mayor",city,"RO","international"],
  ["Fire in Bucharest, Mayor of Rome confirms closure",city,"RO","international"],
  ["Incendiu în București, Autoritățile anunță restricții",city,"RO","local"],
 ];
 for(const [title,place,country,expected] of cases)assert.equal(newsSourceEventTier(global(title),place,country),expected,title);
});

test('country-led reporting clauses and separate geographic governing subjects retain their distinct roles',()=>{
 const nairobi=findCity('184745'),richmondUS=findCity('4781708'),richmondCA=findCity('6122085'),paris=findCity('2988507');
 const cases=[
  ["Floods hit Bucharest, France confirms aid",city,"RO","local"],
  ["Floods hit Bucharest, Hungary sends rescue teams",city,"RO","local"],
  ["Fire in Bucharest, France confirms aid",city,"RO","local"],
  ["Floods hit Bucharest, United States pledges aid",city,"RO","local"],
  ["Incendiu în București, Franța trimite ajutoare",city,"RO","local"],
  ["London reopens schools; storms hit Nairobi, Kenya",null,"KE","international"],
  ["Storms hit Nairobi, Kenya; London reopens schools",null,"KE","international"],
  ["France opens schools; storms hit Nairobi, Kenya",null,"KE","international"],
  ["Paris reopens schools; storms hit Nairobi, Kenya",nairobi,"KE","international"],
  ["Hospital reopens; storms hit Nairobi, Kenya",null,"KE","national"],
  ["Hospital reopens; floods hit Bucharest",city,"RO","local"],
  ["Floods hit Richmond, Canada",richmondUS,"US","international"],
  ["Floods hit Richmond, Canada",richmondCA,"CA","local"],
  ["Fire in Paris, Texas",paris,"FR","international"],
  ["Fire in Bucharest, Hungary",city,"RO","international"],
  ["Fire in Bucharest (Hungary)",city,"RO","international"],
  ["Floods hit Bucharest, France; storms hit Nairobi, Kenya",city,"RO","international"],
  ["Floods hit London; storms hit Nairobi, Kenya",null,"KE","international"],
  ["Fire in Bucharest, Mayor confirms closure",city,"RO","local"],
  ["Fire in Bucharest, Mayor of Rome confirms closure",city,"RO","international"],
  ["Floods hit Bucharest (VIDEO)",city,"RO","local"],
  ["Floods hit Bucharest, Thousands evacuated",city,"RO","local"],
  ["Floods hit Nairobi, Kenya",nairobi,"KE","local"],
  ["Floods hit Nairobi, Kenya",null,"KE","national"],
  ["Floods hit Kenya",nairobi,"KE","national"]
 ];
 for(const [title,place,country,expected] of cases)assert.equal(newsSourceEventTier(global(title),place,country),expected,title);
});

test('affected objects with directly attached admitted locations do not invent a separate territory',()=>{
 const nairobi=findCity('184745'),paris=findCity('2988507');
 const cases=[
  ["Fire damages National Theatre in Bucharest",city,"RO","local"],
  ["Floods hit Red Cross hospital in Bucharest",city,"RO","local"],
  ["Fire damages National Theatre in Bucharest, Romania",city,"RO","local"],
  ["Fire damages National Theatre building in Bucharest",city,"RO","local"],
  ["Fire damages National Theatre in Romania",city,"RO","national"],
  ["Floods hit Red Cross hospital in Nairobi",nairobi,"KE","local"],
  ["Fire damages National Theatre in Paris",paris,"FR","local"],
  ["Fire damages National Theatre in Paris",city,"RO","international"],
  ["Fire damages National Theatre in Bucharest; floods hit London",city,"RO","international"],
  ["Floods hit Oxfordshire; storms hit Nairobi, Kenya",null,"KE","international"],
  ["Floods hit Oxfordshire and homes in Bucharest",city,"RO","international"],
  ["Floods hit London in Bucharest",city,"RO","international"],
  ["Floods hit London; storms hit Red Cross hospital in Nairobi",nairobi,"KE","international"],
  ["Fire damages National Theatre in Bucharest, Hungary",city,"RO","international"],
  ["Floods hit Red Cross hospital in Bucharest; storms hit Paris",city,"RO","international"],
  ["Floods hit Unknownville",city,"RO","international"],
  ["Fire damages National Theatre near Bucharest",city,"RO","international"],
  ["Fire damages National Theatre in Bucharest (VIDEO)",city,"RO","local"],
  ["Floods hit Oxfordshire causing chaos in Bucharest",city,"RO","international"],
  ["Floods hit Oxfordshire then storms hit homes in Bucharest",city,"RO","international"]
 ];
 for(const [title,place,country,expected] of cases)assert.equal(newsSourceEventTier(global(title),place,country),expected,title);
});

test('P0 2026-12-11: explicit facility incidents and territorial service withdrawals belong to their event place',()=>{
 const zalau='Panică la spitalul din Zalău: A amenințat medicii cu un cuțit și a intrat în salon cu defibrilator propriu, după moartea mamei sale';
 const domestic=(name)=>name==='Zalău';
 assert.equal(newsSourceEventTier(global(zalau),city,'RO',undefined,domestic),'national');
 assert.equal(cityTier('Panică la spitalul din București: incident în salon'),'local');
 assert.equal(cityTier('Un cunoscut post de radio dispare din România începând de la 1 ianuarie. Un alt post de radio celebru reapare după 10 ani - HotNews.ro',{publisher:'HotNews.ro'}),'national');
 assert.equal(cityTier('A radio station is withdrawn from Romania after the licence expires'),'national');
 for(const title of [
  'Reporters from Bucharest discuss an incident at a hospital in London',
  'Panică la spitalul din Paris, Texas: incident în salon',
  'Un post de radio din România relatează un incendiu în Londra',
  'Un post de radio dispare din Franța începând de la 1 ianuarie',
  'Police investigate series of doorbell camera thefts in Leicestershire'
 ])assert.equal(cityTier(title),'international',title);
});


test('P0 native incident location uses exact verified city or country independently of publisher and reading language',async()=>{
 const {exactNativeEventPlace}=await import('../.build/src/explore/geography.js');
 const {newsSourceEventTier:publicTier}=await import('../public/news-event-geography.js');
 const tokyo=findCity('1850147'),osaka=findCity('1853909'),seoul=findCity('1835848'),beijing=findCity('1816670'),
  shanghai=findCity('1796236'),cairo=findCity('360630'),nairobi=findCity('184745');
 const positives=[
  ['東京で火災が発生',tokyo,'JP','local'],
  ['東京都で地震が発生した。',tokyo,'JP','local'],
  ['大阪で停電が発生',tokyo,'JP','national'],
  ['大阪市で交通事故が発生',osaka,'JP','local'],
  ['日本で地震が発生',tokyo,'JP','national'],
  ['東京で火災が発生',null,'JP','national'],
  ['东京发生火灾',tokyo,'JP','local'],
  ['北京发生地震',beijing,'CN','local'],
  ['在北京市发生一起火灾。',beijing,'CN','local'],
  ['上海市發生停電',shanghai,'CN','local'],
  ['上海发生洪水',beijing,'CN','national'],
  ['中國發生地震',beijing,'CN','national'],
  ['서울에서 화재 발생',seoul,'KR','local'],
  ['서울특별시에서 지진이 발생했다',seoul,'KR','local'],
  ['대한민국에서 정전 발생',seoul,'KR','national'],
  ['اندلاع حريق في القاهرة',cairo,'EG','local'],
  ['وقوع زلزال في مصر',cairo,'EG','national'],
  ['حدوث فيضانات في نايروبي',nairobi,'KE','local'],
  ['انقطاع الكهرباء في القاهرة',null,'EG','national'],
 ];
 // Korean subject particles differ by noun; the complete locative rule must
 // accept only grammatically bounded incident wording, not arbitrary mention.
 for(const [title,place,country,expected] of positives){
  assert.equal(newsSourceEventTier(global(title),place,country),expected,title);
  assert.equal(publicTier(global(title),place,country),expected,title);
 }
 for(const [title,place,country] of [
  ['東京新聞で火災が発生',tokyo,'JP'],
  ['東京の記者が大阪の火災についてコメント',tokyo,'JP'],
  ['東京付近で地震が発生',tokyo,'JP'],
  ['北京附近发生火灾',beijing,'CN'],
  ['在东京发生火灾的消息在北京传播',beijing,'CN'],
  ['서울신문에서 화재 발생',seoul,'KR'],
  ['서울에서 도쿄 화재 소식 시청',seoul,'KR'],
  ['حريق قرب القاهرة',cairo,'EG'],
  ['وقوع حادث في القاهرة الجديدة',cairo,'EG'],
  ['اندلاع حريق في القاهرة',nairobi,'KE'],
  ['東京で火災が発生',beijing,'CN'],
  ['東京で火災が発生、ソウルで地震が発生',tokyo,'JP'],
 ]){
  assert.equal(newsSourceEventTier(global(title,{publisher:place?.name??'Fixture'}),place,country),'international',title);
  assert.equal(publicTier(global(title),place,country),'international',title);
 }
 assert.equal(exactNativeEventPlace('東京新聞',tokyo,'JP'),null);
 assert.equal(exactNativeEventPlace('서울',seoul,'KR'),'city');
 assert.equal(exactNativeEventPlace('서울',null,'KR'),'country');
 assert.equal(exactNativeEventPlace('서울',tokyo,'JP'),null);
});

test('P0 geographic native-original tiers and identities survive all thirty independent reading locales',async()=>{
 const {LOCALES}=await import('../.build/src/i18n/locale.js');
 const {NewsPageService}=await import('../.build/src/iceo/news-page.js');
 const {validNewsPage}=await import('../.build/src/iceo/news-page-contracts.js');
 const {validNewsPage:publicValidate}=await import('../public/news-page-contracts.js');
 const {epoch,CorpusMemoryStore,NOW}=await import('./fixtures/news-corpus.mjs');
 const tokyo=findCity('1850147');
 const titles=['東京で火災が発生','大阪で停電が発生','日本で地震が発生','서울에서 화재 발생','北京发生地震','اندلاع حريق في القاهرة'];
 const cards=titles.map((title,index)=>{
  const card={...article(6800+index,{published:NOW-(index+1)*1000}),title};
  card.contentHash=hash(cardContent(card));return card;
 });
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards,[],{now:NOW})]),'native-geography-test-writer-key-123456789012345678901234567890',()=>NOW+1000);
 let order=null;
 for(const {code:language} of LOCALES){
  const page=await service.read({language,sourceScope:'all',geographicHome:true,filter:'all',cityId:tokyo.id,countryCode:'JP',cursor:null});
  assert.equal(page.language,language);
  assert.deepEqual(page.coverage,{local:1,national:2,international:3},language);
  assert.equal(page.total,cards.length);
  assert.ok(validNewsPage(page,NOW+1000,tokyo),language);
  assert.ok(publicValidate(page,NOW+1000,tokyo),language);
  const keys=page.items.map(item=>item.key);
  if(order===null)order=keys;else assert.deepEqual(keys,order,language);
  assert.deepEqual(new Set(page.items.map(item=>item.card.sourceUrl)),new Set(cards.map(card=>card.sourceUrl)));
 }
});

test('direct affected cities and civic jurisdictions enter the national package through the exact existing catalog, not publisher nationality',()=>{
 for(const [title,place,country,readerCity] of [
  ['Floods hit Cluj-Napoca','Cluj-Napoca','RO',city],
  ['Craiova city council approves new road repairs','Craiova','RO',city],
  ['Public hospitals in Lyon','Lyon','FR',findCity('2988507')],
  ['Earthquakes hit Lyon','Lyon','FR',null],
  ['Cutremurul a lovit Craiova','Craiova','RO',null],
 ]){
  assert.equal(unambiguousEventCity(place)?.countryCode,country);
  const source=global(title);
  assert.equal(newsSourceEventTier(source,readerCity,country),'international',title);
  const witness=resolveCatalogCity(source,readerCity,country,undefined,eventCityProof);
  assert.ok(witness,title);assert.equal(witnessIdentifies(witness,place),true);
  assert.equal(pageItemEventTier({...source,catalogCity:witness},readerCity,country),'national',title);
  assert.equal(pageItemEventTier({...source,catalogCity:{...witness,revision:'0'.repeat(64)}},readerCity,country),null);
  const foreign=country==='RO'?'FR':'RO';
  assert.equal(resolveCatalogCity(source,null,foreign,undefined,eventCityProof),null,title);
 }
});

test('third-city subject resolution abstains from homonyms, foreign qualifiers, named objects and multiple developments',()=>{
 for(const title of [
  'Floods hit Alexandria',
  'Floods hit Cluj-Napoca, Texas',
  'Floods hit Cluj-Napoca in Canada',
  'Floods hit Cluj-Napoca restaurant',
  'Fans hit Craiova',
  'Craiova launches a new product',
  'Craiova city council approves road repairs in Madrid',
  'Floods hit Craiova; storms hit Madrid',
  'Public hospitals in Craiova, United States',
 ]){
  assert.equal(resolveCatalogCity(global(title),city,'RO',undefined,eventCityProof),null,title);
 }
});

test('canonical geographic page uses direct catalog subjects without modifying source identities or selected language',async()=>{
 const {NewsPageService}=await import('../.build/src/iceo/news-page.js');
 const {validNewsPage}=await import('../.build/src/iceo/news-page-contracts.js');
 const {epoch,CorpusMemoryStore,NOW}=await import('./fixtures/news-corpus.mjs');
 const titles=['Floods hit Cluj-Napoca','Craiova city council approves new road repairs','Floods hit Alexandria','Floods hit Lyon'];
 const cards=titles.map((title,index)=>{
  const card={...article(7400+index,{published:NOW-1000*(index+1)}),title};
  card.contentHash=hash(cardContent(card));return card;
 });
 const stored=epoch(cards),before=JSON.stringify(stored);
 const service=new NewsPageService(new CorpusMemoryStore([stored]),'test-only-direct-city-catalog-signing-key-not-for-production',()=>NOW+1000);
 for(const language of ['ro','fr']){
  const page=await service.read({language,sourceScope:'all',geographicHome:true,filter:'all',cityId:city.id,cityConfirmed:true,countryCode:'RO',cursor:null,period:'recent'});
  assert.ok(validNewsPage(page,NOW+1000,city));assert.equal(page.language,language);
  assert.deepEqual(page.coverage,{local:0,national:2,international:2});
  assert.deepEqual(page.items.map(item=>item.card.id).sort(),cards.map(card=>card.id).sort());
  assert.ok(witnessIdentifies(page.items.find(item=>item.card.id===cards[0].id)?.catalogCity,'Cluj-Napoca'));
  assert.ok(witnessIdentifies(page.items.find(item=>item.card.id===cards[1].id)?.catalogCity,'Craiova'));
  assert.equal(page.items.find(item=>item.card.id===cards[2].id)?.catalogCity,undefined);
 }
 assert.equal(JSON.stringify(stored),before);
});

test('direct weather and police reports require an exact location in the same clause',()=>{
 for(const title of ['Vremea se înrăutățește în România. Sunt anunțate ninsori.',
  'Un nou episod de iarnă grea în România. Cod galben de viscol','Severe weather across Romania']){
  assert.equal(cityTier(title),'national',title);
 }
 for(const title of ['Urmărire ca în filme în București. Un șofer a fost oprit.',
  'Ninsori abundente în București','High-speed police chase in Bucharest']){
  assert.equal(cityTier(title),'local',title);
 }
 for(const title of ['Vremea se înrăutățește în Ungaria. Turiști din România',
  'Bucureștenii urmăresc imagini cu ninsori abundente în Paris',
  'Urmărire ca în filme lângă București','Severe weather in Romania expected next week',
  'Heavy snowfall in Bucharest forecast for tomorrow','Heavy snowfall in Bucharest?','Heavy snowfall in Bucharest, Ohio',
  'Forecast: Heavy snowfall in Bucharest','Prognoză: Ninsori abundente în București',
  'Simulation | Police chase in Bucharest','Readers in Tokyo: Heavy snowfall in Bucharest',
  'Severe weather in Romania. Severe weather in Tokyo',
  'Police chase in Bucharest Square','Severe weather in Romania. Floods in Tokyo']){
  assert.equal(cityTier(title),'international',title);
 }
 const tokyo=findCity('1850147');
 assert.equal(newsSourceEventTier(global('Heavy snowfall in Tokyo'),tokyo,'JP'),'local');
 assert.equal(newsSourceEventTier(global('Weather worsens in Japan'),tokyo,'JP'),'national');
 assert.equal(newsSourceEventTier(global('Weather worsens in Japan Airlines'),tokyo,'JP'),'international');
});

test('direct reports reach the same geographic packages across reader languages',async()=>{
 const {NewsPageService}=await import('../.build/src/iceo/news-page.js');
 const {validNewsPage}=await import('../.build/src/iceo/news-page-contracts.js');
 const {epoch,CorpusMemoryStore,NOW}=await import('./fixtures/news-corpus.mjs');
 const titles=['Urmărire ca în filme în București. Un șofer a fost oprit.',
  'Vremea se înrăutățește în România. Sunt anunțate ninsori.','Heavy snowfall in Tokyo'];
 const cards=titles.map((title,index)=>{
  const card={...article(7500+index,{published:NOW-1000*(index+1)}),title};
  card.contentHash=hash(cardContent(card));return card;
 });
 const stored=epoch(cards),before=JSON.stringify(stored);
 const service=new NewsPageService(new CorpusMemoryStore([stored]),'test-only-weather-edition-signing-key-not-for-production',()=>NOW+1000);
 let order;
 for(const language of ['ro','en','ja']){
  const page=await service.read({language,sourceScope:'all',geographicHome:true,filter:'all',cityId:city.id,cityConfirmed:true,countryCode:'RO',cursor:null,period:'recent'});
  assert.ok(validNewsPage(page,NOW+1000,city));assert.equal(page.language,language);
  assert.deepEqual(page.coverage,{local:1,national:1,international:1});
  const keys=page.items.map(item=>[item.key,item.card.sourceUrl]);
  if(order)assert.deepEqual(keys,order);
  order=keys;
 }
 assert.equal(JSON.stringify(stored),before);
});

test('observed national road-surface conditions require an exact territorial assertion',()=>{
 // Real original, 13 December 2026 19:38, source-level regression only:
 // https://stirileprotv.ro/stiri/actualitate/drumurile-din-romania-s-au-transformat-in-adevarate-patinoare-soferii-pusi-in-dificultate-din-cauza-ghetii.html
 const original='Drumurile din România s-au transformat în adevărate patinoare. Șoferii, puși în dificultate din cauza gheții';
 for(const publisher of ['Stirile ProTV','Other publisher']){
  assert.equal(cityTier(original,{publisher}),'national');
  assert.equal(newsSourceEventTier(global(original,{publisher}),null,'RO'),'national');
  assert.equal(newsSourceEventTier(global(original,{publisher}),null,'HU'),'international');
 }
 for(const [title,country] of [
  ['Șoselele din Franța sunt acoperite de gheață','FR'],
  ['Drumurile din Kenya sunt alunecoase','KE'],
  ['Drumurile naționale din Italia au devenit capcane de gheață','IT'],
  ['Roads across Canada are icy','CA'],
  ['Roads in New Zealand have become ice-covered','NZ'],
 ])assert.equal(newsSourceEventTier(global(title),null,country),'national',title);
 assert.equal(newsSourceEventTier(global('Roads across Romania are icy'),null,'GB'),'international');
 for(const title of [
  'Drumurile din România s-ar putea transforma în patinoare',
  'Drumurile din România sunt acoperite de gheață în Ungaria',
  'Drumurile din România sunt acoperite de gheață?',
  'Roads across Romania are icy next week',
  'Roads across Romania are icy in a simulation',
  'Roads across Romania are icy. Floods hit Japan',
  'Visitors from Romania examine icy roads in France',
  'Roads across Romania are icy in a forecast',
  'Roads across Romania Airlines are icy',
  'Heavy snowfall in Bucharest forecast for tomorrow',
  'Fire in Bucharest, Hungary',
 ])assert.equal(newsSourceEventTier(global(title),null,'RO'),'international',title);
 assert.equal(cityTier('Romania adopts new hospital rules'),'national');
});

test('current corpus originals: directly located diplomatic talks and a national legislature passing a bill',async()=>{
 const {newsSourceEventTier:publicTier}=await import('../public/news-event-geography.js');
 const paris=findCity('2988507');
 // Read-only production corpus observation on 2026-12-16, fence 15493, revision 14838.
 // Preserve the reported place and actual source; the title and URL are not invented.
 const meeting=global('Macron welcomes Zelenskyy in Paris for talks on Ukraine and G20 debrief – Europe live',{
  publisher:'The Guardian',sourceUrl:'https://www.theguardian.com/world/live/2026/dec/16/france-ukraine-macron-zelenskyy-russia-putin-g20-europe-latest-news'});
 const legislation=global('US House passes college sports bill capping international athletes at 20%',{
  publisher:'The Guardian',sourceUrl:'https://www.theguardian.com/sport/2026/dec/15/us-house-passes-sweeping-overhaul-college-sports'});
 for(const tier of [newsSourceEventTier,publicTier]){
  assert.equal(tier(meeting,paris,'FR'),'local');
  assert.equal(tier(meeting,null,'UA'),'international');
  assert.equal(tier(legislation,null,'US'),'national');
  assert.equal(tier(legislation,null,'GB'),'international');
  assert.equal(tier(legislation,null,'CA'),'international');
 }
});

test('diplomatic sites and legislative jurisdictions use the complete named place, not a foreign topic or an attribution',async()=>{
 const {newsSourceEventTier:publicTier}=await import('../public/news-event-geography.js');
 const paris=findCity('2988507'),madrid=findCity('3117735');
 const cases=[
  ['Macron welcomes Zelenskyy in Paris, France for talks on Ukraine',null,'FR','national'],
  ['Macron welcomes Zelenskyy in Paris, Texas for talks on Ukraine',paris,'FR','international'],
  ['Macron welcomes Zelenskyy in Lyon for talks on Paris',paris,'FR','international'],
  ['Macron welcomes Zelenskyy in Paris for talks in London',paris,'FR','international'],
  ['Macron welcomes Zelenskyy in Paris for talks?',paris,'FR','international'],
  ['Macron welcomes Zelenskyy in Paris for virtual talks',paris,'FR','international'],
  ['Macron accueille Zelenskyy à Paris pour des pourparlers',paris,'FR','local'],
  ['Sánchez recibe a Macron en Madrid para conversaciones',madrid,'ES','local'],
  ['Nicușor Dan îl primește pe Macron la București pentru discuții',city,'RO','local'],
  ['Le parlement de France adopte une loi sur le Japon',null,'FR','national'],
  ['Le parlement de France adopte une loi sur le Japon',null,'JP','international'],
  ['El parlamento de España aprueba una ley sobre Japón',null,'ES','national'],
  ['Parlamentul din România aprobă o lege despre Japonia',null,'RO','national'],
  ['Il parlamento di Italia approva la legge',null,'IT','national'],
  ['O parlamento de Portugal aprova uma lei',null,'PT','national'],
  ['Bucharest government adopts new law',city,'RO','local'],
  ['France House passes legislation in a simulation',null,'FR','international'],
  ['US House passes college sports bill?',null,'US','international'],
  ['US House passes college sports bill about Canada',null,'CA','international'],
  ['US House passes a motion about Canada',null,'CA','international'],
  ['Foreign politicians evaluate US House passes college sports bill',null,'US','international'],
  ['US House passes college sports bill, says Japan',null,'JP','international'],
  ['Paris welcomes Canada in London for talks in Paris',paris,'FR','international'],
 ];
 for(const [title,area,country,expect] of cases){
  const s=global(title,{publisher:'Reuters'});
  assert.equal(newsSourceEventTier(s,area,country),expect,title);
  assert.equal(publicTier(s,area,country),expect,title);
 }
 // An unambiguous directly named third city uses the existing replayable
 // original-bound catalog witness. An unqualified homonym remains unverified.
 for(const [title,place,country] of [
  ['Macron welcomes Zelenskyy in Lyon for talks on trade','Lyon','FR'],
  ['Marin welcomes Ionescu in Craiova for talks','Craiova','RO'],
 ]){
  const source=global(title);
  assert.equal(unambiguousEventCity(place)?.countryCode,country);
  const witness=resolveCatalogCity(source,null,country,undefined,eventCityProof);
  assert.ok(witness,title);
  assert.equal(witnessIdentifies(witness,place),true);
  assert.equal(pageItemEventTier({...source,catalogCity:witness},null,country),'national',title);
  assert.equal(pageItemEventTier({...source,catalogCity:{...witness,revision:'0'.repeat(64)}},null,country),null,title);
 }
 assert.equal(resolveCatalogCity(global('Macron welcomes Zelenskyy in Alexandria for talks'),null,'EG',undefined,eventCityProof),null);
});

test('a legislative object accepts exact localized national labels in all supported reading locales',async()=>{
 const {LOCALES}=await import('../.build/src/i18n/locale.js');
 const {newsSourceEventTier:publicTier}=await import('../public/news-event-geography.js');
 assert.equal(LOCALES.length,30);
 for(const {code:locale} of LOCALES)for(const [country,foreign] of [['NL','JP'],['FI','BR'],['BR','KR']]){
  // Controlled grammar and the locale's exact CLDR region label. This checks
  // the common resolver, not an unrestricted original-language parser.
  const label=new Intl.DisplayNames([locale],{type:'region',fallback:'none'}).of(country);
  assert.ok(label&&label!==country,locale+':'+country);
  const source=global(label+' parliament passes a bill',{publisher:'Reuters'});
  for(const tier of [newsSourceEventTier,publicTier]){
   assert.equal(tier(source,null,country),'national',locale+':'+label);
   assert.equal(tier(source,null,foreign),'international',locale+':'+foreign);
  }
 }
});

test('ambiguous bare calendar and common nouns cannot manufacture a local event',async()=>{
 const {resolveSourceGeography}=await import('../.build/src/iceo/news-event-geography.js');
 const {resolveSourceGeography:browserResolve,pageItemEventTier:browserReplay}=await import('../public/news-event-geography.js');
 for(const [id,country,bare,qualified] of [
  ['2643071','GB','Fire in March','Fire in March, England'],
  ['4733624','US','Storms in Spring','Storms in Spring, Texas'],
  ['10689554','IN','Fire in Bank','Fire in Bank, Madhya Pradesh'],
  ['1635283','ID','Fire in Metro','Fire in Metro, Lampung'],
  ['2643071','GB','Hospitals reopen in March','Fire in March, England'],
  ['2643071','GB','Public hospitals in March','Fire in March, England'],
 ]){
  const area=findCity(id);assert.ok(area,id);
  const uncertain=global(bare),certain=global(qualified);
  for(const resolve of [resolveSourceGeography,browserResolve]){
   for(const selected of [area,null])assert.deepEqual(resolve(uncertain,selected,country,undefined,eventCityProof),{tier:'international',witness:null},bare);
   const result=resolve(certain,area,country,undefined,eventCityProof);
   assert.equal(result.tier,'local',qualified);
   assert.ok(result.witness,qualified);
   for(const replay of [pageItemEventTier,browserReplay]){
    assert.equal(replay(uncertain,area,country),'international',bare);
    assert.equal(replay({...certain,catalogCity:result.witness},area,country),'local',qualified);
   }
  }
 }
});

test('title-case civic authority names bind the city without claiming a neighborhood',async()=>{
 const {resolveSourceGeography}=await import('../.build/src/iceo/news-event-geography.js');
 const {resolveSourceGeography:browserResolve,pageItemEventTier:browserReplay}=await import('../public/news-event-geography.js');
 const march=findCity('2643071'),craiova=findCity('680332');
 for(const [title,area,country,other] of [
  ['Bucharest City Council approves new road repairs',city,'RO',craiova],
  ['Bucharest City Council Approves New Road Repairs',city,'RO',craiova],
  ['Bucharest City Council approves a training simulation for road crews',city,'RO',craiova],
  ["Bucharest's City Council approves new road repairs",city,'RO',craiova],
  ['March city council approves new road repairs',march,'GB',null],
  ['March City Council approves new road repairs',march,'GB',null],
 ]){
  const source=global(title);
  for(const resolve of [resolveSourceGeography,browserResolve]){
   const result=resolve(source,area,country,area===city?'Sector 6':undefined,eventCityProof);
   assert.equal(result.tier,'local',title);assert.ok(result.witness,title);
   for(const replay of [pageItemEventTier,browserReplay])assert.equal(replay({...source,catalogCity:result.witness},area,country,area===city?'Sector 6':undefined),'local',title);
   assert.equal(resolve(source,other,country,undefined,eventCityProof).tier,'national',title);
  }
 }
 for(const title of ['Bucharest City Council approves road repairs in Madrid','Bucharest City Council approves a fictional plan in a simulation']){
  for(const resolve of [resolveSourceGeography,browserResolve])assert.deepEqual(resolve(global(title),city,'RO',undefined,eventCityProof),{tier:'international',witness:null},title);
 }
});

test('facility/withdrawal prefixes cannot hide directly attached denial or simulation',async()=>{
 const {resolveSourceGeography}=await import('../.build/src/iceo/news-event-geography.js');
 const {resolveSourceGeography:browserResolve,pageItemEventTier:browserReplay}=await import('../public/news-event-geography.js');
 for(const title of [
  'Panică la spitalul din București ar putea fi o simulare',
  'Incendiu la spitalul din București nu a avut loc',
  'Panică la spitalul din București: nu a avut loc',
  'A radio station is withdrawn from Romania only in a fictional simulation',
 ]){
  const source=global(title);
  for(const resolve of [resolveSourceGeography,browserResolve])assert.deepEqual(resolve(source,city,'RO',undefined,eventCityProof),{tier:'international',witness:null},title);
  for(const replay of [pageItemEventTier,browserReplay])assert.equal(replay(source,city,'RO'),'international',title);
 }
 for(const [title,expect] of [
  ['Panică la spitalul din București: incident în salon','local'],
  ['Incendiu la spitalul din București: nimeni nu a fost rănit','local'],
  ['A radio station is withdrawn from Romania after the licence expires','national'],
 ]){
  const source=global(title);
  for(const resolve of [resolveSourceGeography,browserResolve]){
   const result=resolve(source,city,'RO',undefined,eventCityProof);
   assert.equal(result.tier,expect,title);
   for(const replay of [pageItemEventTier,browserReplay])assert.equal(replay(result.witness?{...source,catalogCity:result.witness}:source,city,'RO'),expect,title);
  }
 }
});
