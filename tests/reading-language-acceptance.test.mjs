import assert from 'node:assert/strict';
import test from 'node:test';
import {assessReading, assessReadingJourney, readingLocales} from '../scripts/qa-reading-language.mjs';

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
  const stage={locale:'ro',epoch:'1',revision:2,context:'A',identity:'B',pass:true};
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
