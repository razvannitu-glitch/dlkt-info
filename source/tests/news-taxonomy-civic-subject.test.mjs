import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as reader from '../public/news-taxonomy.js';
const civic='11000000',url='https://example.com/article';
const evidence=JSON.parse(readFileSync(new URL('./evidence/buletin-civic-subject-20261218.json',import.meta.url),'utf8'));
const cases=[
 ['Imobile degradate din Sectorul 4 vor fi supraimpozitate',civic],
 ['Clădiri abandonate din municipiul Cluj-Napoca sunt supraimpozitate',civic],
 ['Terenurile neîntreținute au fost supraimpozitate',civic],
 ['Biroul Cetățeanului din Sectorul 3 ajunge în cartierul central',civic],
 ['Ghișeul mobil al Primăriei ajunge în cartierul de nord',civic],
 ['Centrul municipal de relații cu cetățenii primește solicitări',civic],
 ['Neglected buildings in Leeds will face a municipal tax surcharge',civic],
 ['Abandoned properties are subject to a local council property tax surcharge',civic],
 ['Municipal mobile citizen service office visits another district',civic],
 ['Local council public service desk opens in a different district',civic],
 ['Imobile degradate din Sectorul 4 nu vor fi supraimpozitate',null],
 ['Imobile degradate din Sectorul 4 ar putea fi supraimpozitate',null],
 ['Clădiri degradate vor fi supraimpozitate?',null],
 ['Dacă imobile degradate vor fi supraimpozitate',null],
 ['Clădiri degradate din Sectorul 4 vor fi vândute',null],
 ['Biroul Cetățeanului din Sectorul 3 nu ajunge în cartierul central',null],
 ['Biroul Cetățeanului din Sectorul 3 ajunge în cartierul central?',null],
 ['Film despre Biroul Cetățeanului din Sectorul 3 ajunge în cartierul central',null],
 ['Un birou din Sectorul 3 ajunge în cartierul central',null],
 ['Biroul publicitar din Sectorul 3 ajunge în cartierul central',null],
 ['Neglected buildings in Leeds might face a municipal tax surcharge',null],
 ['Neglected buildings in Leeds will face a private service surcharge',null],
 ['Private customer service office visits another district',null],
 ['Municipal mobile citizen service office visits another district?',null],
 ['Software engineers launch a new tool and municipal mobile citizen service office visits another district',null],
];
for(const [title,expected] of cases)test('civic source relation: '+title,()=>{
 for(const api of [compiled,reader])assert.equal(api.classifyNewsSubject(title,url)?.category??null,expected,JSON.stringify(api.explainNewsSubject(title,url)));
});
test('captured local tax and municipal service cards change category without any mutation',()=>{
 assert.equal(evidence.length,2);
 for(const {card} of evidence){
  const before=JSON.stringify(card);
  for(const api of [compiled,reader]){
   assert.equal(api.classifyLocalCard(card)?.category,civic);
   assert.equal(api.newsCategory(card),civic);
   assert.equal(JSON.stringify(card),before);
  }
 }
});
