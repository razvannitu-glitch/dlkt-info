import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {data} from 'franc/data.js';
import {francAll} from 'franc';
import {canonicalModelLanguage} from '../.build/src/iceo/field-language.js';
import {prepareReadingLanguage} from '../.build/src/iceo/reading-language-preparation.js';

const require=createRequire(import.meta.url);
const labels=[...new Set(Object.values(data).flatMap(script=>Object.keys(script)))];
const malay={
 title:'Pertandingan NASA mempelawa penyelidik mengkaji semula data kesihatan anak kapal dan penanaman tumbuhan di angkasa',
 summary:'Melalui pertandingan ini, penyelidik digalakkan mengkaji semula data NASA yang sedia ada mengenai kesihatan anak kapal serta penanaman tumbuhan semasa misi angkasa. Cadangan penyelidikan hendaklah dihantar selewat-lewatnya pada 23 Februari 2027.'
};
const indonesian={
 title:'NASA mengadakan lomba riset dengan menganalisis ulang data kesehatan para astronaut dan pembudidayaan tanaman di antariksa',
 summary:'Dalam perlombaan ini, para peneliti diminta menggunakan data NASA yang telah tersedia untuk menyelidiki kesehatan astronaut serta pembudidayaan tanaman di antariksa melalui analisis ulang. Pengajuan usulan penelitian ditutup pada tanggal 23 Februari 2027.'
};

test('the locked franc model can name Malay through its exact individual-language label',()=>{
 const manifest=JSON.parse(readFileSync(require.resolve('franc/package.json'),'utf8'));
 const lock=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url),'utf8'));
 assert.equal(manifest.version,'6.2.0');
 assert.equal(lock.packages['node_modules/franc'].version,manifest.version);
 assert.ok(labels.includes('zlm'),'the independently trained model labels Malay zlm');
 assert.ok(!labels.includes('ms')&&!labels.includes('msa'),'do not assume an unavailable model label');
 assert.deepEqual(labels.filter(label=>canonicalModelLanguage(label)==='ms'),['zlm']);
});

test('Malay model-label projection is explicit, not a general macrolanguage or requested-locale fallback',()=>{
 for(const label of ['zlm','ZLM','zlm-MY','ms','msa'])assert.equal(canonicalModelLanguage(label),'ms',label);
 for(const label of ['id','ind','in'])assert.equal(canonicalModelLanguage(label),'id',label);
 for(const label of ['min','zmi','jav','sun','eng']){
  assert.equal(canonicalModelLanguage(label),new Intl.Locale(label).language,label);
  assert.notEqual(canonicalModelLanguage(label),'ms',label);
 }
 for(const label of labels)if(label!=='zlm'){
  assert.equal(canonicalModelLanguage(label),new Intl.Locale(label).language,label);
 }
 for(const label of ['', 'zlm_ms', 'not-a-language!'])assert.equal(canonicalModelLanguage(label),null,label);
});

test('actual Malay text resolves the franc label without inventing stronger model separation',()=>{
 for(const field of ['title','summary']){
  const predictions=francAll(malay[field],{minLength:10});
  assert.equal(predictions[0][0],'zlm',field);
  assert.equal(canonicalModelLanguage(predictions[0][0]),'ms',field);
  assert.equal(predictions[1][0],'ind',field);
  assert.equal(canonicalModelLanguage(predictions[1][0]),'id',field);
  assert.ok(predictions[0][1]-predictions[1][1]<0.05,'ambiguous evidence stays below the unchanged corroboration threshold');
 }
});

test('the real preparation verifier keeps the natural NASA Malay and Indonesian pairs unconfirmed',async()=>{
 // Authored from the NASA pilot facts, independently reviewed for meaning.
 // Label normalization alone cannot satisfy the existing statistical gates.
 assert.deepEqual(await prepareReadingLanguage(malay.title,malay.summary,'ms'),[]);
 assert.deepEqual(await prepareReadingLanguage(indonesian.title,indonesian.summary,'id'),[]);
 assert.deepEqual(await prepareReadingLanguage(malay.title,malay.summary,'id'),[]);
 assert.deepEqual(await prepareReadingLanguage(indonesian.title,indonesian.summary,'ms'),[]);
});
