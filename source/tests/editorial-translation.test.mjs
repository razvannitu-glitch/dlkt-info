import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {prepareEditorialTranslation,acceptEditorialTranslation} from '../.build/src/iceo/editorial-translation.js';

const now=Date.parse('2026-11-29T12:00:00Z');
const card=(patch={})=>{
 const result={id:'a'.repeat(24),identity:'fixture:translation',title:'A controlled headline',summary:'A controlled excerpt.',topic:'world',kind:'publication',sourceUrl:'https://www.gov.uk/government/news/fixture',publisher:'Fixture',sourceIds:['fixture'],date:'2026-11-29T10:00:00Z',dateLabel:'Published',observedAt:'2026-11-29T11:00:00Z',boundary:'Fixture',attribution:'Fixture',sourceState:'verified',deadline:null,version:null,...patch};
 return Object.freeze({...result,contentHash:createHash('sha256').update(JSON.stringify(cardContent(result))).digest('hex')});
};
const grant=(original,patch={})=>({...{decisionId:'fixture-decision',cardId:original.id,identity:original.identity,contentHash:original.contentHash,sourceUrl:original.sourceUrl,sourceLanguage:'en',targetLanguage:'ro',translatorVersion:'fixture-v1',fields:['title'],evidenceUrl:'https://example.com/fixture-rights',reviewedAt:'2026-11-29T11:00:00Z',expiresAt:'2026-11-29T13:00:00Z',transmissionApproved:true,publicationApproved:true},...patch});
const prepare=(original,approval,target='ro',version='fixture-v1',clock=now)=>prepareEditorialTranslation(original,approval,target,version,clock);
const accept=(original,approval,response,target='ro',clock=now)=>acceptEditorialTranslation(original,approval,target,'fixture-v1',clock,response);

test('default deny; only exact field-specific rights permit minimum provider payload',()=>{
 const original=card(),approval=grant(original);
 assert.equal(prepare(original,null),null);
 const request=prepare(original,approval);
 assert.deepEqual(request.input,{sourceLanguage:'en',targetLanguage:'ro',fields:{title:original.title}});
 assert.deepEqual(Object.keys(request.input).sort(),['fields','sourceLanguage','targetLanguage']);
 assert.ok(Object.isFrozen(request.input.fields));
 for(const patch of [{transmissionApproved:false},{publicationApproved:false},{fields:[]},{fields:['title','title']},{fields:['fullArticle']},{sourceLanguage:'und'},{sourceLanguage:'ro'},{evidenceUrl:'http://example.com/'},{reviewedAt:'2026-11-29T12:01:00Z'},{reviewedAt:'2026-11-31T12:00:00Z'},{expiresAt:'2026-11-29T12:00:00Z'},{identity:'substitution'},{contentHash:'b'.repeat(64)},{sourceUrl:'https://www.gov.uk/other'},{cardId:'b'.repeat(24)}]){
  assert.equal(prepare(original,grant(original,patch)),null,JSON.stringify(patch));
 }
 assert.equal(prepare(original,approval,'fr'),null);
 assert.equal(prepare(original,approval,'RO'),null);
 assert.equal(prepare(original,approval,'ro','other'),null);
 assert.equal(prepare({...original,title:'Changed without hash'},approval),null);
 for(const variant of [card({kind:'legal-document'}),card({sourceState:'stale'}),card({sourceState:'partial'}),card({summary:undefined})]){
  const a=grant(variant,{fields:['summary']});
  assert.equal(prepare(variant,a),null);
 }
});

test('deterministic key separates content revision, rights revision, locale, fields and translator',()=>{
 const original=card(),approval=grant(original),request=prepare(original,approval);
 assert.equal(request.key,prepare(original,approval).key);
 const changed=card({title:'Different headline'});
 const alternatives=[
  prepare(changed,grant(changed)),
  prepare(original,grant(original,{decisionId:'another-review'})),
  prepare(original,grant(original,{targetLanguage:'fr'}),'fr'),
  prepare(original,grant(original,{fields:['summary','title']})),
  prepare(original,grant(original,{translatorVersion:'fixture-v2'}),'ro','fixture-v2')
 ];
 for(const item of alternatives)assert.notEqual(item.key,request.key);
 assert.equal(prepare(original,grant(original,{fields:['summary','title']})).key,prepare(original,grant(original,{fields:['title','summary']})).key);
});

test('response correlation fails closed; originals and absent summaries remain unchanged',()=>{
 const original=card({summary:undefined}),approval=grant(original),request=prepare(original,approval),before=JSON.stringify(original);
 const response={key:request.key,targetLanguage:'ro',fields:{title:'Un titlu de test'}};
 const projection=accept(original,approval,response);
 assert.deepEqual(projection.translated,{title:'Un titlu de test'});
 assert.equal(JSON.stringify(original),before);
 assert.ok(Object.isFrozen(projection.translated));
 assert.equal(projection.contentHash,original.contentHash);
 for(const invalid of [{...response,key:'wrong'},{...response,targetLanguage:'en'},{...response,fields:{}},{...response,fields:{title:'Titlu',summary:'Invented'}},{...response,fields:{title:original.title}},{...response,fields:{title:'<script>bad</script>'}},{...response,fields:{title:'text\u202e'}},{...response,fields:{title:'x'.repeat(4001)}},{...response,extra:'untrusted'}]){
  assert.equal(accept(original,approval,invalid),null);
 }
 assert.equal(accept(original,approval,response,'fr'),null);
 assert.equal(accept(original,null,response),null);
 assert.equal(accept(original,approval,response,'ro',Date.parse(approval.expiresAt)),null);
 assert.equal(accept(card({title:'New version'}),approval,response),null);
});
