import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCALES,t} from '../.build/src/i18n/locale.js';
import {localReading,localReadingPreview,localCoverageReading,admissionText} from '../.build/src/local/presentation.js';
import {transportCards} from '../.build/src/local/transport.js';
import {findCity} from '../.build/src/local/cities.js';

const checked='2026-12-08T11:00:00.000Z',now=Date.parse(checked);
const bucharest=findCity('683506'),palma=findCity('2512989'),london=findCity('2643743');
const forecast={kind:'forecast',title:'Weather in Bucharest',text:'Hourly forecast temperatures -1.3–0.8 °C. Total precipitation 0.8 mm over the six hourly periods. Highest hourly wind-speed forecast 14.8 km/h (not gusts).',validFrom:checked,validTo:'2026-12-08T17:00:00.000Z'};
const heating={kind:'utility-notice',id:'bucharest:cmteb:sector-3',title:'Hot-water notice',text:'Operator record',context:{place:'Sector 3, Bucharest'}};
const localEvent={kind:'event',title:'Concert de Nadal',text:'Concert de Nadal',facts:['Listed admission terms: entrada libre con reserva previa (aforo limitado)'],context:{place:'Casal Solleric',when:'2026-12-08 · a partir de las 16 h (Europe/Madrid)',startsAt:'2026-12-08T15:00:00Z'}};
const spanish='Por obras se suprime la parada 101 hasta las 22 h en dirección a Palma.';
const bus={kind:'transport-notice',title:'Obras',text:'TIB reports a change affecting 101 and access to Palma. Check the operator notice for affected stops and directions.',facts:['Operator notice published: 2026-12-08','Affected lines: 101',spanish],context:{when:'2026-12-08 · operator end time 22:00 (Europe/Madrid)'}};
const notice={kind:'municipal-news',title:'Acord del Consell',publisher:'Ajuntament de Palma',boundary:'Attribution is not independent validation.',context:{sourceDate:'2026-12-08'}};
const tube=transportCards([{id:'central',name:'Central',modeName:'tube',lineStatuses:[{statusSeverityDescription:'Minor Delays',statusSeverity:9,validityPeriods:[]}]}],checked,now)[0];

test('the thirty local readings retain amounts, times, source wording, and qualified admission',()=>{
 const before=JSON.stringify([forecast,heating,localEvent,bus,notice,tube]);
 for(const {code} of LOCALES){
  const number=new Intl.NumberFormat(code),weather=localReading(forecast,bucharest,now,code);
  assert.ok(weather.paragraphs[0].includes(number.format(14.8)+'\u00a0km/h'),code);
  assert.ok(localReadingPreview(forecast,bucharest,code).includes(number.format(0.8)+'\u00a0mm'),code);
  assert.ok(weather.period,code);
  assert.ok(localReadingPreview(heating,bucharest,code).includes(number.format(3)),code);
  assert.ok(localReading(heating,bucharest,now,code).title,code);
  const event=localReading(localEvent,palma,now,code);
  assert.equal(event.title,localEvent.title);
  assert.ok(event.paragraphs.some(value=>value.includes('Casal Solleric')),code);
  assert.ok(event.paragraphs[1].length>10,code);
  assert.ok(admissionText('20 euros solo para mayores de edad',code).includes('20 euros solo para mayores de edad'),code);
  const tib=localReading(bus,palma,now,code);
  assert.equal(tib.title,bus.title);
  assert.ok(tib.paragraphs.some(value=>value.includes(spanish)),code);
  assert.ok(tib.paragraphs.some(value=>value.includes('101')),code);
  assert.ok(tib.period.includes('Europe/Madrid'),code);
  assert.equal(localReading(notice,palma,now,code).title,notice.title);
  assert.ok(localReading(tube,london,now,code).paragraphs[0].includes('Central: Minor Delays'),code);
  if(code!=='en'){
   assert.doesNotMatch(weather.paragraphs[0],/Hourly forecast temperatures|not gusts/i,code);
   assert.doesNotMatch(tib.paragraphs.join(' '),/Operator notice \(original wording\)|TIB reports a change/,code);
   assert.doesNotMatch(event.paragraphs.join(' '),/Free admission|advance reservation|Capacity is limited/i,code);
  }
 }
 assert.equal(JSON.stringify([forecast,heating,localEvent,bus,notice,tube]),before);
 const french=localReading(localEvent,palma,now,'fr');
 assert.match(french.paragraphs[0],/À partir de 16:00/);
 assert.equal(french.paragraphs[1],'Entrée gratuite · Réservation préalable · Places limitées');
 assert.match(localReading(localEvent,palma,now,'ja').nextStep,/主催/);
});

test('coverage retains unavailable, expired, empty and partial source states across all locales',()=>{
 const base={city:palma,cards:[],newsSources:[],coverage:[]};
 const item=(domain,state,checkedAt=checked)=>({domain,state,checkedAt,sourceUrl:domain==='transport'?'https://www.tib.org/es/avisos':'https://noticies.palma.es/inici',note:'Source scope.'});
 for(const {code} of LOCALES){
  const rows=localCoverageReading({...base,coverage:[item('transport','ready'),item('administration','unavailable'),item('events','ready','2026-12-08T10:54:59Z'),item('accommodation','not-covered')]},now,code);
  assert.equal(rows.length,5);
  assert.equal(rows[1].domain,'transport');assert.ok(rows[1].text.includes('TIB')&&rows[1].text.includes('EMT'),code);
  assert.equal(rows[2].sourceUrl,'https://noticies.palma.es/inici');
  assert.equal(rows[4].sourceUrl,null);
  if(code!=='en'){
   assert.ok(rows[2].text.includes(t(code,'homeLocalUnverifiedCoverage')),code);
   assert.ok(rows[3].text.includes(t(code,'homeLocalCheckExpired')),code);
   assert.doesNotMatch(rows.map(x=>x.text).join(' '),/could not be verified|not connected for this city|could not be checked/i,code);
   const mixed=localCoverageReading({...base,cards:[{kind:'event',validTo:'2026-12-08T12:00:00.000Z'}],coverage:[item('events','partial')]},now,code);
   assert.ok(mixed[1].text.includes(t(code,'partialCoverage')),code);
   assert.ok(!mixed[1].text.includes(t(code,'homeLocalCheckUnavailable')),code);
  }
 }
 const unknown={...forecast,text:'Additional restriction issued by the operator.'};
 assert.equal(localReadingPreview(unknown,bucharest,'ar'),null);
 assert.deepEqual(localReading(unknown,bucharest,now,'ar').paragraphs,[unknown.text]);
});
