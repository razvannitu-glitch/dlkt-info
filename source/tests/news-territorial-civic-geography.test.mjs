import assert from 'node:assert/strict';
import test from 'node:test';
import {findCity,eventCityProof} from '../.build/src/local/cities.js';
import {newsCard} from '../.build/src/local/service.js';
import {resolveSourceGeography,pageItemEventTier} from '../.build/src/iceo/news-event-geography.js';
import {article} from './fixtures/news-corpus.mjs';

// Committed public corpus 17632/revision16942, 2026-12-19T09:06:48.719Z.
// Exact admitted original titles, URLs and revisions, not publisher geography.
const globalOriginals=[
  {
    "id": "bc44beb561999cf3bf588098",
    "title": "Australian bank, United Way Bengaluru to rejuvenate four lakes",
    "sourceUrl": "https://www.thehindu.com/news/cities/bangalore/commonwealth-bank-of-australia-united-way-bengaluru-join-hands-to-rejuvenate-four-lakes/article71832368.ece",
    "publisher": "The Hindu",
    "contentHash": "c102dd2c0d8841ea64db936331bfb6b7062201fe77403e3d7373ce4d822f2983",
    "country": "IN",
    "expected": "international"
  },
  {
    "id": "4f82e992bc16e4046383e878",
    "title": "Five police commissionerates mark major shift in Bengaluru’s policing amid rising crime in 2026",
    "sourceUrl": "https://www.thehindu.com/news/national/karnataka/five-police-commissionerates-mark-major-shift-in-bengalurus-policing-amid-rising-crime-in-2026/article71814612.ece",
    "publisher": "The Hindu",
    "contentHash": "0b0528aa06f3aa682dfd061e31c933419a459bc703fd1b588f90e1df4f29f1b7",
    "country": "IN",
    "expected": "local"
  },
  {
    "id": "b2fb9bb1f169380d29c28ab5",
    "title": "Traseele a 11 linii de transport public din București vor fi modificate luni şi marţi. Străzile pe care traficul va fi restricţionat",
    "sourceUrl": "https://www.digi24.ro/stiri/actualitate/social/traseele-a-11-linii-de-transport-public-din-bucuresti-vor-fi-modificate-luni-si-marti-strazile-pe-care-traficul-va-fi-restrictionat-4086851",
    "publisher": "Digi24",
    "contentHash": "42da5095403703b79b8584caac699f6541245d0b67e1e9fa880c63e392866095",
    "country": "RO",
    "expected": "local"
  },
  {
    "id": "8d48c415170a8eea6abd8df4",
    "title": "Bucureștiul a plătit 21 de milioane de lei pe luminițe. Mai bine îmi spuneți că sunt Grinch care atacă Crăciunul decât să nu întreb care sunt prioritățile unui oraș - HotNews.ro",
    "sourceUrl": "https://hotnews.ro/bucurestiul-a-platit-21-de-milioane-de-lei-pe-luminite-mai-bine-imi-spuneti-ca-sunt-grinch-care-ataca-craciunul-decat-sa-nu-intreb-care-sunt-prioritatile-unui-oras-2436169",
    "publisher": "HotNews.ro",
    "contentHash": "575aadf6ccf39ec6dab65172a1d27ff07ea1410fe76b45ae4dcd55f7592de368",
    "country": "RO",
    "expected": "local"
  },
  {
    "id": "c725ead6b50e695ba43ff865",
    "title": "Taximetriștii din București, obligați să accepte plata cu cardul – proiect oficial de regulament pentru POS obligatoriu în taxi - HotNews.ro",
    "sourceUrl": "https://hotnews.ro/taximetristii-din-bucuresti-obligati-sa-accepte-plata-cu-cardul-proiect-oficial-de-regulament-pentru-pos-obligatoriu-in-taxi-2436448",
    "publisher": "HotNews.ro",
    "contentHash": "9bc46cfd8ec6189b99863cb5b7d2c5432c9a53140656c164f329dcf20be2f54b",
    "country": "RO",
    "expected": "local"
  },
  {
    "id": "4b7b7f559023700602cb9b5d",
    "title": "Two held in raids on illegal matka gambling, horse race betting in Bengaluru",
    "sourceUrl": "https://www.thehindu.com/news/cities/bangalore/two-held-in-raids-on-illegal-matka-gambling-horse-race-betting/article71831582.ece",
    "publisher": "The Hindu",
    "contentHash": "25ebb7c4262c49bf00f7e8afe722654a22d3e986b62c40b37a1984b5966835bc",
    "country": "IN",
    "expected": "local"
  },
  {
    "id": "80f3b9f09309d298bfbf77df",
    "title": "Bengaluru police arrest 11 individuals evading court sessions",
    "sourceUrl": "https://www.thehindu.com/news/cities/bangalore/bengaluru-police-arrest-11-individuals-evading-court-sessions/article71831481.ece",
    "publisher": "The Hindu",
    "contentHash": "5ca703c547f27f34c422e36668f1493772ee8c28c869b62eeed17777beb6bc38",
    "country": "IN",
    "expected": "local"
  },
  {
    "id": "89693f0751217608bf2dc086",
    "title": "CET București Sud revine treptat la normal. ELCEN avertizează însă asupra uzurii accelerate a echipamentelor",
    "sourceUrl": "https://stirileprotv.ro/stiri/actualitate/cet-bucuresti-sud-revine-treptat-la-normal-elcen-avertizeaza-insa-asupra-uzurii-accelerate-a-echipamentelor.html",
    "publisher": "Știrile ProTV",
    "contentHash": "49a8639942f0f1f0ea04f55e979db76daf9a7cd92b9b53db8d173135592bf0a9",
    "country": "RO",
    "expected": "international"
  },
  {
    "id": "f16b96d104a3b13c74d35792",
    "title": "Reacția dură a Moscovei despre planul României de a-și recupera aurul din Rusia. Amenințarea către București",
    "sourceUrl": "https://stirileprotv.ro/stiri/international/reactia-dura-a-moscovei-despre-planul-romaniei-de-a-si-recupera-aurul-din-rusia-amenintarea-catre-bucuresti.html",
    "publisher": "Știrile ProTV",
    "contentHash": "750807f0c57a0c4dbf8e909ac8d6aaf2f6c7ef2e4ce88124e342f1a620334a85",
    "country": "RO",
    "expected": "international"
  },
  {
    "id": "c7ec87d19314a737da23fd4a",
    "title": "Peste 3.200 de blocuri din București au rămas fără căldură. Termoenergetica și ELCEN se acuză reciproc",
    "sourceUrl": "https://www.digi24.ro/stiri/peste-3-200-de-blocuri-din-bucuresti-au-ramas-fara-caldura-termoenergetica-si-elcen-se-acuza-reciproc-4086391",
    "publisher": "Digi24",
    "contentHash": "9494b516f9f4fdc333115ffb3be20cbbfe082dfee267a458c90d1e361d8d354b",
    "country": "RO",
    "expected": "local"
  }
];
const localOriginals=[
  {
    "expected": "international",
    "a": {
      "id": "local-news:683506:bucharest-buletin:2fcf97a5b244f4cfafd22976",
      "url": "https://buletin.de/bucuresti/cat-costa-un-instalator-in-bucuresti-si-ilfov-preturile-pentru-montarea-unei-centrale-a-caloriferelor-sau-inlocuirea-tevilor/",
      "title": "Cât costă un instalator în București și Ilfov. Prețurile pentru montarea centralelor, a caloriferelor sau înlocuirea țevilor",
      "topic": "city",
      "byline": "By Deniz Garguli",
      "cityId": "683506",
      "summary": "Prețurile pe care cetățenii din București și Ilfov trebuie să le achite în situația în care au nevoie de un instalator diferă semnificativ în funcție de tipul lucrării și de serviciile incluse. Cetățenii trebuie să țină cont că tarifele afișate în anunțuri nu reprezintă întotdeauna costul final.",
      "sourceId": "bucharest-buletin",
      "checkedAt": "2026-12-19T09:04:49.218Z",
      "publisher": "Buletin de București",
      "geoAnchors": [
        "București"
      ],
      "validUntil": "2026-12-19T09:09:49.218Z",
      "attribution": "Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/",
      "documentUrl": "https://buletin.de/bucuresti/feed/",
      "publishedAt": "2026-12-19T08:44:07.000Z",
      "documentHash": "bc70ea2a846a8d039f256fcd1b0d2f8fb981bfb889c90fa2b0f7b506fa013052",
      "geographyBasis": "article-place-reference"
    }
  },
  {
    "expected": "local",
    "a": {
      "id": "local-news:683506:bucharest-buletin:6ee4f0e92bfccfa0a9aef915",
      "url": "https://buletin.de/bucuresti/clubul-seniorilor-din-sectorul-1-ar-putea-fi-consolidat-si-restaurat-cu-peste-50-de-milioane-de-lei-cladirea-realizata-in-1912-se-afla-intr-o-zona-protejata/",
      "title": "Clubul Seniorilor din Sectorul 1 ar putea fi consolidat și restaurat cu peste 50 de milioane de lei. Clădirea se află într-o zona protejată",
      "topic": "city",
      "byline": "By Deniz Garguli",
      "cityId": "683506",
      "summary": "Primăria din Sectorul 1 ar putea restaura și consolida Clubul Seniorilor ce funcționează în cadrul unui imobil aflat pe strada Ion Slătineanu nr. 16.",
      "sourceId": "bucharest-buletin",
      "checkedAt": "2026-12-19T09:04:49.218Z",
      "publisher": "Buletin de București",
      "geoAnchors": [
        "Sectorul 1"
      ],
      "validUntil": "2026-12-19T09:09:49.218Z",
      "attribution": "Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/",
      "documentUrl": "https://buletin.de/bucuresti/feed/",
      "publishedAt": "2026-12-19T07:59:42.000Z",
      "documentHash": "bc70ea2a846a8d039f256fcd1b0d2f8fb981bfb889c90fa2b0f7b506fa013052",
      "geographyBasis": "article-place-reference"
    }
  },
  {
    "expected": "local",
    "a": {
      "id": "local-news:683506:bucharest-buletin:967a4ef19841f98ce1a08f84",
      "url": "https://buletin.de/bucuresti/peste-14-milioane-de-lei-pentru-trei-biserici-din-sectorul-6-inainte-de-sarbatori-ce-lucrari-vor-fi-finantate-de-primarie/",
      "title": "Peste 1,4 milioane de lei pentru trei biserici din Sectorul 6, înainte de Sărbători. Ce lucrări vor fi finanțate de Primărie",
      "topic": "city",
      "byline": "By Andreea Tudor",
      "cityId": "683506",
      "summary": "Trei biserici din Sectorul 6 ar urma să primească peste 1,4 milioane de lei (TVA inclus) din bugetul local, potrivit unui proiect supus la votul consilierilor locali în ședința de marți, 22 decembrie.",
      "sourceId": "bucharest-buletin",
      "checkedAt": "2026-12-19T09:04:49.218Z",
      "publisher": "Buletin de București",
      "geoAnchors": [
        "Sectorul 6"
      ],
      "validUntil": "2026-12-19T09:09:49.218Z",
      "attribution": "Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/",
      "documentUrl": "https://buletin.de/bucuresti/feed/",
      "publishedAt": "2026-12-19T07:44:38.000Z",
      "documentHash": "bc70ea2a846a8d039f256fcd1b0d2f8fb981bfb889c90fa2b0f7b506fa013052",
      "geographyBasis": "article-place-reference"
    }
  },
  {
    "expected": "local",
    "a": {
      "id": "local-news:683506:bucharest-buletin:acd8f83708df03bcdb6df769",
      "url": "https://buletin.de/bucuresti/insolventa-stb-val-de-contestatii-pe-rolul-instantei-sase-firme-si-zeci-de-angajati-reclama-ca-au-de-recuperat-mai-multi-bani-de-la-companie/",
      "title": "Insolvența STB | Val de contestații pe rolul instanței. Șase firme și zeci de angajați reclamă că au de recuperat mai mulți bani de la companie",
      "topic": "transport",
      "byline": "By Andreea Tudor",
      "cityId": "683506",
      "summary": "Șase firme și zeci de angajați ai Societății de Transport București (STB SA) reclamă creanțe mai mari decât cele recunoscute de administratorul judiciar al companiei. Peste 100 de contestații împotriva tabelului preliminar al creanțelor se află pe rolul Tribunalului București, potrivit informațiilor publicate pe portalul instanțelor de judecată.",
      "sourceId": "bucharest-buletin",
      "checkedAt": "2026-12-19T09:04:49.218Z",
      "publisher": "Buletin de București",
      "geoAnchors": [
        "București"
      ],
      "validUntil": "2026-12-19T09:09:49.218Z",
      "attribution": "Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/",
      "documentUrl": "https://buletin.de/bucuresti/feed/",
      "publishedAt": "2026-12-19T05:41:30.000Z",
      "documentHash": "bc70ea2a846a8d039f256fcd1b0d2f8fb981bfb889c90fa2b0f7b506fa013052",
      "geographyBasis": "article-place-reference"
    }
  },
  {
    "expected": "local",
    "a": {
      "id": "local-news:683506:bucharest-buletin:b5736f43d96c8e6f3ce34cf4",
      "url": "https://buletin.de/bucuresti/bani-mai-multi-pentru-sportivii-de-performanta-din-sectorul-2-sumele-se-suplimenteaza-cu-acordul-consilierilor-locali/",
      "title": "Bani mai mulți pentru sportivii de performanță din Sectorul 2. Sumele se suplimentează cu acordul consilierilor locali",
      "topic": "city",
      "byline": "By Diana Matei",
      "cityId": "683506",
      "summary": "Sportivii de performanță din Sectorul 2 ar putea primi bani mai mulți, drept recompense pentru performanțe. Consiliul Local votează suplimentarea sumelor cu 125.000 de lei, în ședința din 22 decembrie.",
      "sourceId": "bucharest-buletin",
      "checkedAt": "2026-12-19T09:04:49.218Z",
      "publisher": "Buletin de București",
      "geoAnchors": [
        "Sectorul 2"
      ],
      "validUntil": "2026-12-19T09:09:49.218Z",
      "attribution": "Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/",
      "documentUrl": "https://buletin.de/bucuresti/feed/",
      "publishedAt": "2026-12-19T03:00:00.000Z",
      "documentHash": "bc70ea2a846a8d039f256fcd1b0d2f8fb981bfb889c90fa2b0f7b506fa013052",
      "geographyBasis": "article-place-reference"
    }
  },
  {
    "expected": "local",
    "a": {
      "id": "local-news:683506:bucharest-buletin:7a62b4ae0a805fd2786b07ab",
      "url": "https://buletin.de/bucuresti/sistemul-de-taxare-din-10-statii-de-metrou-va-fi-schimbat-metrorex-a-semnat-contractul-de-peste-101-milioane-de-lei/",
      "title": "Sistemul de taxare din 10 stații de metrou va fi schimbat. Metrorex a semnat contractul de peste 101 milioane de lei",
      "topic": "transport",
      "byline": "By Alexandru Stan",
      "cityId": "683506",
      "summary": "În curând sistemul de taxare din 10 stații de metrou va fi schimbat. Metrorex a semnat contractul de peste 101 milioane de lei cu consorțiul format din trei firme declarat câștigător. Este vorba despre cele două racorduri neechipate cu sistemul actual de taxare.",
      "sourceId": "bucharest-buletin",
      "checkedAt": "2026-12-19T09:04:49.218Z",
      "publisher": "Buletin de București",
      "geoAnchors": [
        "Metrorex"
      ],
      "validUntil": "2026-12-19T09:09:49.218Z",
      "attribution": "Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/",
      "documentUrl": "https://buletin.de/bucuresti/feed/",
      "publishedAt": "2026-12-18T13:48:19.000Z",
      "documentHash": "bc70ea2a846a8d039f256fcd1b0d2f8fb981bfb889c90fa2b0f7b506fa013052",
      "geographyBasis": "article-place-reference"
    }
  }
];
const ro=findCity('683506'),inCity=findCity('1277333'),jp=findCity('1850147');
const scoped=(source,city,country=city?.countryCode)=>resolveSourceGeography(source,city,country,undefined,eventCityProof);
function original(row){const {country,expected,...card}=row;return {kind:'global',card:{...article(60120),...card}};}
test('verified civic subjects and direct sites in the actual production corpus use exact catalog identity',()=>{
 for(const item of globalOriginals){
  const source=original(item),city=item.country==='IN'?inCity:ro;
  const located=scoped(source,city,item.country);
  assert.equal(located.tier,item.expected,item.title);
  if(item.expected==='local'){
   assert.ok(located.witness?.places.some(proof=>proof.candidates.some(candidate=>candidate[0]===city.id)),item.title);
   assert.equal(scoped(source,null,item.country).tier,'national',item.title);
   assert.equal(scoped(source,jp,'JP').tier,'international',item.title);
   assert.equal(pageItemEventTier({...source,catalogCity:located.witness},city,item.country),'local',item.title);
   assert.equal(pageItemEventTier(source,city,item.country),'international',item.title);
  }
 }
});
test('local public-service and proposal geography uses retained subject and corroborating original excerpt',()=>{
 for(const {a,expected} of localOriginals){
  const source={kind:'local',card:newsCard(a,ro)},located=scoped(source,ro,'RO');
  assert.equal(located.tier,expected,a.title);
  if(expected==='local'){
   assert.equal(scoped(source,null,'RO').tier,'national',a.title);
   assert.equal(pageItemEventTier({...source,...(located.witness?{catalogCity:located.witness}:{})},ro,'RO'),'local',a.title);
  }
 }
});
test('the same civic jurisdiction grammar supports novel cities and other original languages',()=>{
 for(const [title,city] of [
  ['Tokyo police detain 3 suspects',jp],
  ['Public transport routes in Quito will be rerouted on Monday and Tuesday',findCity('3652462')],
  ['3,000 homes in Nairobi are without water',findCity('184745')],
  ['120 viviendas en Bogotá se quedaron sin agua',findCity('3688689')],
  ['200 logements à Lyon sont sans chauffage',findCity('2996944')],
  ['Bangalore police arrest 7 people',inCity],
 ]){
  assert.ok(city,title);
  const source=original({title,sourceUrl:'https://example.com/fixture',publisher:'Controlled original',contentHash:'a'.repeat(64),id:'fixture'});
  const result=scoped(source,city,city.countryCode);assert.equal(result.tier,'local',title);
  assert.equal(pageItemEventTier({...source,catalogCity:result.witness},city,city.countryCode),'local',title);
 }
});
test('a city mention, uncertain site, foreign action, mixed development or disguised opinion does not prove a civic jurisdiction',()=>{
 const draft=globalOriginals.find(item=>item.id==='c725ead6b50e695ba43ff865');
 assert.equal(scoped(original({...draft,title:draft.title.replace('în taxi -','în taxi la Viena -')}),ro,'RO').tier,'international','removing an exact publisher suffix must preserve the preceding foreign location');
 for(const title of [
  'Tourists from Bengaluru arrested in Tokyo','Bengaluru police arrest 11 individuals in Tokyo',
  'Bengaluru police might arrest 11 individuals','Bengaluru police did not arrest 11 individuals',
  'Two held in raids on illegal gambling in Bengaluru and Tokyo','Bengaluru Bank to improve lakes',
  'Public transport routes near Bucharest will be modified on Monday',
  '200 homes in Bucharest or Vienna are without heat',
  'Public transport routes in Lima will be rerouted on Monday and Tuesday',
  '200 homes in Bucharest, Texas are without heat',
  '200 homes in Bucharest are without heat. A fire breaks out in Vienna',
  'Bucureștiul nu a plătit 21 de milioane de lei pe luminițe',
 ]){
  const source=original({title,sourceUrl:'https://example.com/fixture',publisher:'Controlled original',contentHash:'a'.repeat(64),id:'fixture'});
  assert.equal(scoped(source,title.includes('Bengaluru')?inCity:ro,title.includes('Bengaluru')?'IN':'RO').tier,'international',title);
 }
 const club=localOriginals.find(({a})=>a.title.startsWith('Clubul')).a;
 for(const patch of [
  {title:club.title.replace('ar putea fi','nu va fi')},
  {summary:club.summary.replace('Sectorul 1','Sectorul 2')},
  {summary:club.summary+' Un incendiu izbucnește în Viena.'},
  {summary:club.summary.replace('Clubul Seniorilor','Clubul Sportivilor')},
  {title:club.title.replace('Clubul Seniorilor','Clubul Seniorilor din Viena')},
 ]){
  const source={kind:'local',card:newsCard({...club,...patch},ro)};
  assert.equal(scoped(source,ro,'RO').tier,'international',JSON.stringify(patch));
 }
});
