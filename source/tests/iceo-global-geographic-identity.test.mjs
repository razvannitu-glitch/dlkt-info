import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCALES } from '../.build/src/i18n/locale.js';
import { findCity, listCountries, eventCityProof } from '../.build/src/local/cities.js';
import { resolveSourceGeography } from '../.build/src/iceo/news-event-geography.js';
import { NewsPageService } from '../.build/src/iceo/news-page.js';
import { cardContent } from '../.build/src/iceo/card-validation.js';
import { validNewsPage } from '../.build/src/iceo/news-page-contracts.js';
import { validNewsPage as publicValidate } from '../public/news-page-contracts.js';
import { pageItemEventTier as publicTier } from '../public/news-event-geography.js';
import { article, hash, epoch, local, CorpusMemoryStore, NOW } from './fixtures/news-corpus.mjs';

// Synthetic incident assertions exercise only the deterministic place and
// reading contracts. They do not claim that any of these incidents occurred.
const NOW_MS=NOW+1000;
const KEY='fixture-only-geographic-identity-key-123456789012345678901234567890';
const build=(id,title,extra={})=>{const card={...article(id,{published:NOW-(id%100+1)*1000}),title,...extra};card.contentHash=hash(cardContent(card));return card;};
const reader=(cards)=>new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW_MS);
const query=(language,cityId,countryCode)=>({language,sourceScope:'all',geographicHome:true,filter:'all',cityId,cityConfirmed:cityId!==null,countryCode,cursor:null,period:'recent'});
const expectSingle=async (id,title,cityId,countryCode,expected,extra={})=>{
 const city=cityId===null?null:findCity(cityId);if(cityId!==null)assert.ok(city&&city.countryCode===countryCode);
 const source=build(id,title,extra),p=await reader([source]).read(query('en',cityId,countryCode));
 assert.ok(validNewsPage(p,NOW_MS,city??undefined),title+' server validation');
 assert.ok(publicValidate(p,NOW_MS,city??undefined),title+' public validation');
 assert.equal(p.total,1,title+' event count');
 assert.deepEqual(p.coverage,{local:expected==='local'?1:0,national:expected==='national'?1:0,international:expected==='international'?1:0},title+' coverage');
 assert.equal(publicTier(p.items[0],city,countryCode),expected,title+' browser tier');
 assert.equal(p.items[0].card.sourceUrl,source.sourceUrl);assert.equal(p.items[0].card.id,source.id);assert.equal(p.items[0].card.contentHash,source.contentHash);
};
const cases=[
 ['confirmed road closure applies to the reported country','Floods in Romania close roads in several counties','683506','RO','national'],
 ['same incident in a country-only edition','Floods in Romania close roads in several counties',null,'RO','national'],
 ['confirmed road closure across administrative divisions','Storms in Canada blocked roads across three provinces.',null,'CA','national'],
 ['a foreign road closure stays international','Floods in Romania close roads in several counties',null,'FR','international'],
 ['a second named place cannot be stripped','Floods in Romania close roads in France',null,'RO','international'],
 ['a possible consequence is not a confirmed incident','Floods in Romania may close roads in several counties',null,'RO','international'],
 ['ambiguous name stays unresolved with a road closure','Floods in Georgia close roads in several counties',null,'GE','international'],
 ['a simulation is not an incident','Floods in Romania close roads in several counties in a simulation',null,'RO','international'],
 ['same-country ambiguous name gives country, never selected city','Fire in Springfield','4409896','US','national'],
 ['same-country ambiguous name does not follow a second selected city','Fire in Springfield','4250542','US','national'],
 ['same-country ambiguous name, country-only','Fire in Springfield',null,'US','national'],
 ['cross-country homonym cannot be assigned to selected Canada city','Fire in Victoria','6174041','CA','international'],
 ['cross-country homonym cannot be assigned to chosen US city','Fire in Victoria','4739157','US','international'],
 ['cross-country homonym cannot be assigned to selected country','Fire in Victoria',null,'CA','international'],
 ['exact qualifying region uniquely identifies city','Fire in Springfield, Illinois','4250542','US','local'],
 ['qualifying region excludes another domestic city','Fire in Springfield, Illinois','4409896','US','national'],
 ['qualifying region cannot imply foreign city','Fire in Springfield, Illinois','2988507','FR','international'],
 ['exact qualifying country uniquely identifies city','Fire in Richmond, Canada','6122085','CA','local'],
 ['country qualifier alone cannot locate multi-ID domestic city','Fire in Richmond, United States','4781708','US','national'],
 ['region and country still insufficient when two identities have same alias','Fire in Cambridge, Massachusetts, United States','4931972','US','national'],
 ['contradictory country qualifier cannot provide city','Fire in London, France','2643743','GB','international'],
 ['multiword city names: Portuguese connector','Fire in Rio de Janeiro','3451190','BR','local'],
 ['multiword city names: Swahili connector','Fire in Dar es Salaam','160263','TZ','local'],
 ['multiword city names: Spanish connectors','Fire in Santa Cruz de la Sierra','3904906','BO','local'],
 ['multiword city names: German connector','Fire in Frankfurt am Main','2925533','DE','local'],
 ['catalog-native Japanese city alias','京都で火災が発生','1857910','JP','local'],
 ['catalog-native Japanese administrative spelling','京都市で火災が発生','1857910','JP','local'],
 ['catalog-native Japanese alias in different domestic city','京都市で火災が発生','1850147','JP','national'],
 ['catalog-native Japanese city alias in country-only edition','京都市で火災が発生',null,'JP','national'],
 ['catalog-native Japanese alias cannot imply foreign city','京都市で火災が発生','1835848','KR','international'],
 ['catalog-native Korean alias','부산에서 화재 발생','1838524','KR','local'],
 ['catalog-native Simplified Chinese alias','广州发生地震','1809858','CN','local'],
 ['exact localized country label with abbreviations: Spanish VI','Fire in Islas Vírgenes de EE. UU.',null,'VI','national'],
 ['exact localized country label with abbreviations: Malay VI','Fire in Kepulauan Virgin A.S.',null,'VI','national'],
 ['single-character exact localized country label: Korean GU','Fire in 괌',null,'GU','national'],
 ['intentionally ambiguous country remains guarded','Fire in Georgia',null,'GE','international'],
 ['preserve established exact city-state identity','Fire in Singapore','1880252','SG','local'],
 ['foreign qualifier cannot be bypassed by selected city','Fire in Bucharest, Hungary','683506','RO','international'],
 ['explicit national label never follows selected city alias','Fire in Mexico',null,'MX','national'],
 ['country name is not the city of Mozambique','Fire in Mozambique','1037390','MZ','national'],
 ['country name is not the capital of Djibouti','Fire in Djibouti','223817','DJ','national'],
 ['country name is not the capital of San Marino','Fire in San Marino','3168070','SM','national'],
 ['qualified foreign homonym denied without relying on capital preference','Fire in Paris, Texas','2988507','FR','international'],
 ['qualified exact city with region selected','Fire in Paris, Texas','4717560','US','local'],
 ['known city alias is not a publisher suffix','Fire in Kyoto Chronicle','1857910','JP','international'],
 ['proximity does not prove city','Fire near Kyoto','1857910','JP','international'],
 ['country alias cannot promote unrelated foreign city','Fire in Mexico','1699805','PH','international'],
 ['native question cannot establish near identity','京都で火災が発生？','1857910','JP','international'],
 ['native denial cannot establish near identity','京都で火災は発生していない','1857910','JP','international'],
 ['guarded national label never follows a coincident city alias','Fire in Jordan','8224045','HK','international'],
 ['lowercase common city word does not establish a geographic identity','Fire in nice','2990440','FR','international'],
 ['multiple separately named cities are not one administrative operand','Fire in London and Paris','2643743','GB','international'],
 ['multiple separately named cities cannot imply selected second city','Fire in London and Paris','2988507','FR','international'],
 ['complete localized country label with literal parentheses','Fire in Myanmar (Burma)',null,'MM','national'],
 ['complete localized country label with comma and punctuation','Fire in R.A.S. Hong Kong, China',null,'HK','national'],
 ['complete localized country label with internal parentheses','Fire in Cocos (Keeling) Islands',null,'CC','national'],
 ['destination audience is not a local event location','Hospital reopens to Bucharest residents','683506','RO','international'],
 ['lowercase foreign qualifier is still authoritative','Hospital closes in Bucharest, hungary','683506','RO','international'],
 ['additional contradictory country qualifier cannot be discarded','Hospital reopens in Bucharest, Romania, Hungary','683506','RO','international'],
 ['generic question cannot establish a local event location','Hospital reopens in Bucharest?','683506','RO','international'],
 ['district of a foreign city cannot be interpreted as the selected city','Hospital reopens in Bucharest district of Budapest','683506','RO','international'],
 ['negated fire cannot create local event evidence','No fire in Bucharest','683506','RO','international'],
 ['canonical punctuation belongs to exact city name, not an external qualifier','Fire in Halle (Saale)','2911522','DE','local'],
 ['canonical parentheses distinguish exact city identities','Fire in Frankfurt (Oder)','2925535','DE','local'],
 ['canonical city name contains literal commas','Fire in Sant Pere, Santa Caterina i La Ribera','3119123','ES','local'],
];
for(const [i,[name,title,id,country,tier]] of cases.entries())test('global identity: '+name,()=>expectSingle(80000+i,title,id,country,tier));

// An explicit question or denial in the original outranks a contradictory
// affirmative excerpt, even when the latter has publisher-supplied keywords.
const negatives=[['東京で火災が発生したのか','1850147'],['北京没有地震','1816670'],['서울에서는 화재가 없었다','1835848'],['القاهرة لم تشهد حريقا','360630'],['لا توجد حرائق في القاهرة','360630']];
for(const [i,[title,cityId]] of negatives.entries())test('explicit native non-assertion cannot be promoted by excerpt: '+title,()=>{
 const id=80400+i,city=findCity(cityId),sourceUrl='https://globalvoices.org/2026/11/22/controlled-publication-'+id+'/';assert.ok(city);
 // A reviewed RSS feed permits excerpts; indexed DW originals do not.
 return expectSingle(id,title,cityId,city.countryCode,'international',{sourceUrl,identity:sourceUrl,id:hash(sourceUrl).slice(0,24),publisher:'Global Voices',sourceIds:['gv-world'],topic:'world',byline:'Synthetic fixture author',licenseUrl:'https://creativecommons.org/licenses/by/3.0/',attribution:'Source: Global Voices. Controlled fixture.',summary:'Fire in '+city.name,articleSubject:{basis:'publisher-jsonld',articleUrl:sourceUrl,sections:[],keywords:[city.name]}});
});

test('all 30 reader locales replay the same geographic identities, tiers, category membership and ordering',async()=>{
 assert.equal(LOCALES.length,30);
 const city=findCity('1857910');assert.ok(city);
 const cards=['京都で火災が発生','大阪市で交通事故が発生','Fire in Victoria','Earthquake hits Brazil'].map((title,i)=>build(80500+i,title));
 const service=reader(cards);let first;
 for(const {code:language} of LOCALES){
  const page=await service.read(query(language,city.id,city.countryCode));
  assert.equal(page.language,language);
  assert.deepEqual(page.coverage,{local:1,national:1,international:2},language);
  assert.equal(page.total,cards.length,language);assert.ok(validNewsPage(page,NOW_MS,city),language);assert.ok(publicValidate(page,NOW_MS,city),language);
  const snapshot={items:page.items.map(item=>({key:item.key,id:item.card.id,sourceUrl:item.card.sourceUrl,hash:item.card.contentHash,category:item.category,tier:publicTier(item,city,city.countryCode)})),coverage:page.coverage,geographicPackages:page.geographicPackages,counts:page.counts,total:page.total};
  if(first===undefined)first=snapshot;else assert.deepEqual(snapshot,first,language+' changed geography or identity');
 }
});

test('all 30 explicit country qualifiers use original label and catalog identity, not reader locale',async()=>{
 const city=findCity('6174041');assert.ok(city&&city.countryCode==='CA');
 for(const [i,{code:locale}] of LOCALES.entries()){
  const countryLabel=new Intl.DisplayNames([locale],{type:'region',fallback:'none'}).of('CA');assert.ok(countryLabel&&countryLabel!=='CA',locale);
  await expectSingle(80700+i,'Fire in Victoria, '+countryLabel,city.id,city.countryCode,'local');
 }
});

test('public validation rejects a stale, fabricated, malformed or incomplete catalog identity witness',async()=>{
 const city=findCity('2988507');assert.ok(city);
 const page=await reader([build(80501,'Floods hit Lyon')]).read(query('en',city.id,city.countryCode));
 assert.ok(validNewsPage(page,NOW_MS,city));assert.ok(publicValidate(page,NOW_MS,city));
 const row=page.items[0];assert.equal(publicTier(row,city,city.countryCode),'national');
 const w=row.catalogCity;assert.ok(w,'a national third-city original must bind a proof');
 const deny=(changed,why)=>{
  assert.equal(publicTier(changed,city,city.countryCode),null,why);
  assert.equal(publicValidate({...page,items:[changed]},NOW_MS,city),false,why+' page');
 };
 // A legacy five-field city assertion lacks the pinned identity authority.
 const legacy={id:'999999999999',name:'Lyon',countryCode:'FR',sourceId:row.card.id,revision:row.card.contentHash};
 deny({...row,catalogCity:legacy},'legacy fabricated ID');
 assert.equal(w.version,'event-city-identity-1');assert.equal(w.sourceId,row.card.id);assert.equal(w.revision,row.card.contentHash);
 assert.ok(Array.isArray(w.places)&&w.places.length>0);
 const pos=w.places.findIndex(place=>place.candidates.some(candidate=>candidate[0]==='2996944'));assert.notEqual(pos,-1,'Lyon identity');
 const leaf=w.places[pos];assert.ok(leaf.siblings.length>0&&Number.isInteger(leaf.index));
 const replace=(changes)=>({...row,catalogCity:{...w,places:w.places.map((p,i)=>i===pos?{...p,...changes}:p)}});
 for(const [field,value] of [['revision','0'.repeat(64)],['sourceId','0'.repeat(24)],['version','event-city-identity-0']])deny({...row,catalogCity:{...w,[field]:value}},field);
 deny(replace({label:'Nancy'}),'place label');
 deny(replace({candidates:[]}),'empty candidate leaf');
 deny(replace({candidates:[['999999999999','Lyon','FR','France','Auvergne-Rhône-Alpes'],...leaf.candidates.slice(1)]}),'fabricated city ID');
 deny(replace({candidates:leaf.candidates.map(c=>[c[0],c[1],c[2],'Other Country',c[4]])}),'country label');
 deny(replace({candidates:leaf.candidates.map(c=>[c[0],c[1],c[2],c[3],'Other Region'])}),'region qualifier identity');
 deny(replace({candidates:[...leaf.candidates,['6455259','Other','FR','France','Other Region']]}),'candidate count');
 deny(replace({index:leaf.index+1}),'proof index');
 deny(replace({siblings:['0'.repeat(64),...leaf.siblings.slice(1)]}),'proof path');
 deny(replace({siblings:leaf.siblings.slice(1)}),'truncated proof path');
 deny({...row,catalogCity:{...w,places:[]} },'empty witness');
 const omitted={...row};delete omitted.catalogCity;
 assert.equal(publicValidate({...page,items:[omitted]},NOW_MS,city),false,'omit a required city proof');
 const corrected={...row.card,title:'Floods hit Lyon, United States'};corrected.contentHash=hash(cardContent(corrected));
 deny({...row,card:corrected},'source correction invalidates identity proof');
});

test('a proof cannot conceal a competing catalog identity to make an ambiguous city local',async()=>{
 const city=findCity('4781708');assert.ok(city);
 const page=await reader([build(80502,'Fire in Richmond, United States')]).read(query('en',city.id,city.countryCode));
 assert.ok(validNewsPage(page,NOW_MS,city));assert.ok(publicValidate(page,NOW_MS,city));assert.equal(publicTier(page.items[0],city,city.countryCode),'national');
 const row=page.items[0],w=row.catalogCity;assert.equal(w?.version,'event-city-identity-1');
 const n=w.places.findIndex(place=>place.candidates.some(c=>c[0]===city.id));assert.notEqual(n,-1);
 const leaf=w.places[n];assert.ok(leaf.candidates.filter(c=>c[2]==='US').length>=2);
 const forged={...row,catalogCity:{...w,places:w.places.map((p,i)=>i===n?{...p,candidates:p.candidates.filter(c=>c[0]===city.id)}:p)}};
 assert.equal(publicTier(forged,city,city.countryCode),null,'truncated ambiguous candidate list');
 assert.equal(publicValidate({...page,items:[forged]},NOW_MS,city),false);
});

// A valid membership receipt for one operand cannot conceal a competing named
// governing subject. The browser has no catalog search and must not interpret
// omitted evidence as proof that another proper geographic operand is absent.
test('selective valid membership cannot promote an original with a competing governing subject',async()=>{
 const city=findCity('683506');assert.ok(city);
 const source=build(80503,'Madrid city council approves road repairs in Bucharest');
 const page=await reader([source]).read(query('en',city.id,city.countryCode));
 assert.ok(validNewsPage(page,NOW_MS,city));assert.ok(publicValidate(page,NOW_MS,city));
 assert.equal(publicTier(page.items[0],city,city.countryCode),'international');
 const row=page.items[0],proof=eventCityProof('Bucharest');assert.ok(proof);
 const forged={...row,catalogCity:{version:'event-city-identity-1',sourceId:source.id,revision:source.contentHash,places:[proof]}};
 // A valid but insufficient membership proof may be rejected or remain
 // international, but cannot create a nearer tier than the immutable original.
 assert.ok([null,'international'].includes(publicTier(forged,city,city.countryCode)),'selective omission of Madrid must not create local evidence');
 assert.equal(publicValidate({...page,items:[forged],coverage:{local:1,national:0,international:0},geographicPackages:{local:[1],national:[],international:[]}},NOW_MS,city),false,'browser page cannot be forged into a nearer geographic package');
});

test('all 244 supported country and territory labels in all 30 locales replay exactly',()=>{
 const codes=listCountries().map(country=>country.code);assert.equal(codes.length,244);assert.equal(LOCALES.length,30);
 // Existing reviewed ambiguity policy: these labels are not unconditionally
 // geographic despite CLDR naming a country. They require extra evidence.
 const guarded=new Set(['GE','JO','TD','CG','CD','NE','OM']);
 const cache=new Map();const lookup=label=>{if(!cache.has(label))cache.set(label,eventCityProof(label));return cache.get(label)};
 let checked=0;const failures=[];
 for(const {code:locale} of LOCALES){
  const display=new Intl.DisplayNames([locale],{type:'region',fallback:'none'});
  for(const country of codes){
   const label=display.of(country);assert.ok(label&&label!==country,locale+':'+country);
   const expected=guarded.has(country)?'international':'national';
   const source={kind:'global',card:build(90000+checked,'Fire in '+label)};
   const {tier,witness}=resolveSourceGeography(source,null,country,undefined,lookup);
   const actual=publicTier(witness?{...source,catalogCity:witness}:source,null,country);
   if(tier!==expected||actual!==expected)failures.push({locale,country,label,expected,tier,actual});
   checked++;
  }
 }
 assert.equal(checked,7320);assert.deepEqual(failures,[]);
});

test('an explicitly named district and verified city parent use the existing neighborhood package only for that selected district',async()=>{
 const city=findCity('683506');assert.ok(city);const q=query('ro',city.id,city.countryCode);
 const source=build(80504,'Incendiu în cartierul Drumul Taberei din București');
 const service=reader([source]);
 const p=await service.read({...q,neighborhood:'Drumul Taberei'});
 assert.ok(validNewsPage(p,NOW_MS,city));assert.ok(publicValidate(p,NOW_MS,city));
 assert.deepEqual(p.coverage,{neighborhood:1,local:0,national:0,international:0});
 assert.equal(publicTier(p.items[0],city,city.countryCode,'Drumul Taberei'),'neighborhood');
 const omitted={...p.items[0]};delete omitted.catalogCity;
 assert.equal(publicValidate({...p,items:[omitted]},NOW_MS,city),false,'district parent must have an authenticated city identity');
 const other=await service.read({...q,neighborhood:'Pajura'});
 assert.ok(publicValidate(other,NOW_MS,city));assert.deepEqual(other.coverage,{neighborhood:0,local:1,national:0,international:0});
});

test('a validated original local RSS source cannot substitute a publisher anchor for an omitted city certificate',async()=>{
 const fixture=local(1),{city}=fixture;
 // local(1) uses the real local RSS parser, reviewed B365 definition and
 // article/document bindings; its content is a controlled synthetic assertion.
 const service=new NewsPageService(new CorpusMemoryStore([epoch([],[fixture])]),KEY,()=>NOW_MS);
 const p=await service.read(query('ro',city.id,city.countryCode));
 assert.ok(validNewsPage(p,NOW_MS,city));assert.ok(publicValidate(p,NOW_MS,city));
 assert.equal(p.total,1);const row=p.items[0];assert.equal(row.kind,'local');
 assert.equal(publicTier(row,city,city.countryCode),'local');
 assert.ok(row.catalogCity?.places.some(proof=>proof.candidates.some(candidate=>candidate[0]===city.id)));
 const omitted={...row};delete omitted.catalogCity;
 assert.ok([null,'international'].includes(publicTier(omitted,city,city.countryCode)),'verified RSS city mention still requires its authenticated global identity');
 assert.equal(publicValidate({...p,items:[omitted]},NOW_MS,city),false);
});
