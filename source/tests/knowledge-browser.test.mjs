import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {KNOWLEDGE_CARDS} from '../.build/src/iceo/knowledge-catalog.js';
import {knowledgeCatalogForReading,knowledgeReading,knowledgeReadingLanguage,knowledgeRightsForCard,knowledgeEditorialPayload,validateKnowledgeCatalog} from '../.build/src/iceo/knowledge.js';
import {knowledgeRightsCandidates} from './fixtures/knowledge-rights-candidates.mjs';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {newsCategoryLabel} from '../.build/src/iceo/news-taxonomy.js';

class Node {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};this.textContent='';}
 append(...nodes){this.children.push(...nodes);}
 setAttribute(name,value){this.attributes[name]=value;}
}
const compiled=readFileSync('.build/src/iceo/knowledge-browser.js','utf8');
const shared=compiled.replace(/^import .+;\r?\n/gmu,'').replace(/^export function /gmu,'function ');
function renderer(language){
 const document={createElement:tag=>new Node(tag),createElementNS:(_namespace,tag)=>new Node(tag),createTextNode:text=>({textContent:text})};
 const context={document,getLocale:()=>language,knowledgeReading,knowledgeReadingLanguage,knowledgeRightsForCard,newsCategoryLabel};
 runInNewContext(shared+'\nthis.render=knowledgeCardNode;',context);
 return context.render;
}
function descendants(node){return [node,...(node.children??[]).flatMap(descendants)];}

test('knowledge renderer creates only inline news cards with unique accessible identities',()=>{
 for(const language of ['en','ro','it']){
  const render=renderer(language),ids=[];
  for(const card of KNOWLEDGE_CARDS){
   const inline=render(card,card.geography?'city':'global');
   assert.equal(inline.tagName,'article');assert.equal(inline.lang,language);
   assert.equal(inline.dataset.newsStreamKey,'knowledge:'+card.id);assert.equal(inline.dataset.editionPart,'stream');
   const title=descendants(inline).find(node=>node.className==='knowledge-card-title');
   assert.equal(title.tagName,'h3');assert.equal(title.textContent,card.copy[language].title);
   assert.equal(inline.attributes['aria-labelledby'],title.id);
   ids.push(...descendants(inline).filter(node=>node.id).map(node=>node.id));
   assert.equal(descendants(inline).some(node=>node.tagName==='img'),false);
   assert.equal(descendants(inline).some(node=>node.className==='knowledge-explore'),false);
   const links=descendants(inline).filter(node=>node.tagName==='a'),rights=knowledgeRightsForCard(card);
   assert.deepEqual(links.map(node=>node.href),rights?[rights.licenseUrl,rights.policyUrl,card.source.url]:[card.source.url]);
   assert.ok(links.every(link=>link.target==='_blank'&&link.rel==='noopener noreferrer'));
  }
  assert.equal(new Set(ids).size,ids.length);
 }
});

test('inline knowledge keeps the real city label for country fallback and labels general facts honestly',()=>{
 const local=KNOWLEDGE_CARDS.find(card=>card.id==='torino-museo-egizio-1824');
 const general=KNOWLEDGE_CARDS.find(card=>card.id==='venus-rotation');
 for(const language of ['en','ro','it']){
  const render=renderer(language);
  for(const scope of ['city','country']){
   const node=render(local,scope),label=descendants(node).find(value=>value.className==='knowledge-topic');
   assert.equal(node.dataset.knowledgeScope,scope);assert.equal(label.textContent,local.geography.label[language]);
   const source=descendants(node).find(value=>value.className==='knowledge-source');
   assert.equal(source.href,local.source.url);assert.equal(source.target,'_blank');assert.equal(source.rel,'noopener noreferrer');
   assert.equal(descendants(node).some(value=>value.className==='knowledge-explore'),false);
   assert.equal(node.children.some(value=>value.dataset?.knowledgeShare),false);
  }
  const node=render(general,'global'),label=descendants(node).find(value=>value.className==='knowledge-topic');
  assert.equal(label.textContent,{en:'General knowledge',ro:'Fapt general',it:'Conoscenza generale'}[language]);
  const review=descendants(node).find(value=>value.tagName==='time');assert.equal(review.dateTime,general.reviewedAt);
 }
});

test('useful and elsewhere formats have distinct translated labels and truthful source checks',()=>{
 const labels={en:{useful:'One useful thing',elsewhere:'Works elsewhere'},ro:{useful:'Un lucru util',elsewhere:'Functioneaza in alta parte'},it:{useful:'Una cosa utile',elsewhere:'Funziona altrove'}};
 for(const language of ['en','ro','it']){
  for(const format of ['useful','elsewhere']){
   const card=KNOWLEDGE_CARDS.find(item=>item.format===format);assert.ok(card);
   const node=renderer(language)(card,'global'),all=descendants(node);
   assert.equal(all.find(item=>item.className==='knowledge-category-tag').textContent,labels[language][format]);
   assert.equal(all.find(item=>item.tagName==='time').dateTime,card.reviewedAt,'publishing never restamps evidence review');
   assert.equal(all.find(item=>item.tagName==='a').href,card.source.url);
   assert.equal(node.dataset.knowledgeFormat,format);
  }
 }
});


test('reviewed cross-border cards retain their real geographic origin in the global slot',()=>{
 const card=KNOWLEDGE_CARDS.find(item=>item.id==='dlkt-elsewhere-helsinki-shared-workshop');assert.ok(card);
 for(const language of ['en','ro','it']){
  const node=renderer(language)(card,'global'),all=descendants(node);
  assert.equal(node.dataset.knowledgeScope,'global');
  assert.equal(all.find(item=>item.className==='knowledge-topic').textContent,card.geography.label[language]);
  assert.equal(all.find(item=>item.tagName==='a').href,card.source.url);
  assert.equal(all.find(item=>item.tagName==='time').dateTime,card.reviewedAt);
 }
});


test('licensed laboratory and release-candidate cards render exact credits and safe links inside existing provenance in each language',()=>{
 const disclosures={en:'Original DLKT synthesis and translations',ro:'Sinteza originala si traduceri DLKT',it:'Sintesi originale e traduzioni DLKT'};
 for(const card of [...knowledgeRightsCandidates,...KNOWLEDGE_CARDS.filter(item=>knowledgeRightsForCard(item)!==null)]){
  const rights=knowledgeRightsForCard(card);assert.ok(rights);
  for(const language of ['en','ro','it']){
   const node=renderer(language)(card,'global'),all=descendants(node);
   const provenance=all.find(item=>item.className==='knowledge-provenance');assert.ok(provenance);
   assert.ok(provenance.children.some(item=>item.textContent.includes(rights.credit)&&item.textContent.includes(disclosures[language])));
   const links=all.filter(item=>item.tagName==='a');
   assert.deepEqual(links.map(item=>item.href),[rights.licenseUrl,rights.policyUrl,card.source.url]);
   assert.ok(links.every(item=>item.target==='_blank'&&item.rel==='noopener noreferrer'));
   assert.equal(all.find(item=>item.className==='knowledge-topic').textContent,card.geography.label[language]);
   assert.equal(all.find(item=>item.tagName==='time').dateTime,card.reviewedAt);
   assert.equal(all.some(item=>item.tagName==='img'),false);
  }
 }
});

test('the renderer refuses mismatched rights bindings rather than silently dropping their credit',()=>{
 const card=structuredClone(knowledgeRightsCandidates[0]);card.source.publisher='Unverified publisher';
 assert.throws(()=>renderer('en')(card,'global'),/KNOWLEDGE_RIGHTS_BINDING_INVALID/);
});

test('French reading uses complete editorial copy, translated controls and unchanged sources and review dates',()=>{
 const editions=knowledgeCatalogForReading(KNOWLEDGE_CARDS,'fr-CA');
 const restricted=KNOWLEDGE_CARDS.find(card=>knowledgeRightsForCard(card)!==null);
 assert.deepEqual(editions.map(card=>card.id),KNOWLEDGE_CARDS.filter(card=>card!==restricted).map(card=>card.id));
 for(const locale of ['en','ro','it'])assert.strictEqual(knowledgeCatalogForReading(KNOWLEDGE_CARDS,locale),KNOWLEDGE_CARDS);
 const formats={recipe:'Idée de recette',care:'Agir ensemble',elsewhere:'Ailleurs dans le monde',useful:'Conseil pratique','on-this-day':'Ce jour-là','did-you-know':'Le saviez-vous ?'};
 const render=renderer('fr-FR');
 for(const card of editions){
  const edition=card.readingEditions.fr,article=render(card,card.geography?'city':'global'),nodes=descendants(article);
  assert.equal(article.lang,'fr');
  assert.equal(nodes.find(node=>node.tagName==='h3').textContent,edition.title);
  assert.equal(nodes.find(node=>node.className==='knowledge-explanation').textContent,edition.explanation);
  assert.equal(nodes.find(node=>node.tagName==='summary').textContent,'À retenir');
  assert.ok(nodes.some(node=>node.textContent===edition.connection));
  assert.equal(nodes.find(node=>node.className==='knowledge-topic').textContent,card.geography?edition.geographyLabel:'Culture générale');
  assert.equal(nodes.find(node=>node.className==='knowledge-category-tag').textContent,formats[card.format??'did-you-know']);
  assert.equal(nodes.find(node=>node.className==='knowledge-source').href,card.source.url);
  assert.equal(nodes.find(node=>node.tagName==='time').dateTime,card.reviewedAt);
  assert.ok(nodes.some(node=>node.textContent?.includes('Source vérifiée le')));
  for(const field of ['title','explanation','connection'])assert.notEqual(edition[field],card.copy.en[field]);
 }
 assert.equal(knowledgeReading(editions.find(card=>card.id==='apple-cinnamon-oats'),'fr').copy.title,'Porridge chaud à la pomme et à la cannelle');
 assert.equal(knowledgeReading(editions.find(card=>card.id==='bucharest-athenaeum-circular-foundations'),'fr').geographyLabel,'Bucarest, Roumanie');
 assert.throws(()=>knowledgeReading(restricted,'fr'),/KNOWLEDGE_READING_UNAVAILABLE/);
 const withoutPlace=structuredClone(editions.find(card=>card.geography));
 delete withoutPlace.readingEditions.fr.geographyLabel;
 assert.equal(knowledgeCatalogForReading([withoutPlace],'fr').length,0);
 assert.throws(()=>knowledgeReading(withoutPlace,'fr'),/KNOWLEDGE_READING_UNAVAILABLE/);
 const amended=structuredClone(restricted);
 amended.readingEditions=structuredClone(editions[0].readingEditions);
 assert.notEqual(knowledgeEditorialPayload(amended),knowledgeEditorialPayload(restricted));
 assert.throws(()=>validateKnowledgeCatalog([amended]),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 amended.readingEditions.fr.explanation='';
 assert.throws(()=>validateKnowledgeCatalog([amended]),/KNOWLEDGE_CARD_INVALID/);
});

test('all selected languages render the complete authorized editorial catalog, controls and attribution',()=>{
 const base=new Set(['en','ro','it']);
 const unrestricted=KNOWLEDGE_CARDS.filter(card=>knowledgeRightsForCard(card)===null);
 for(const {code} of LOCALES){
  const visible=knowledgeCatalogForReading(KNOWLEDGE_CARDS,code);
  assert.deepEqual(visible.map(card=>card.id),(base.has(code)?KNOWLEDGE_CARDS:unrestricted).map(card=>card.id),code);
  const render=renderer(code);
  for(const card of visible){
   const expected=base.has(code)?card.copy[code]:card.readingEditions[code];
   const article=render(card,card.geography?'country':'global'),nodes=descendants(article);
   assert.equal(article.lang,code);
   assert.equal(nodes.find(node=>node.tagName==='h3').textContent,expected.title);
   assert.equal(nodes.find(node=>node.className==='knowledge-explanation').textContent,expected.explanation);
   assert.ok(nodes.some(node=>node.textContent===expected.connection));
   assert.equal(nodes.find(node=>node.className==='knowledge-source').href,card.source.url);
   assert.equal(nodes.find(node=>node.tagName==='time').dateTime,card.reviewedAt);
   if(!base.has(code)){
    const englishNodes=descendants(renderer('en')(card,card.geography?'country':'global'));
    for(const field of ['title','explanation','connection'])assert.notEqual(expected[field],card.copy.en[field],code+'/'+card.id+'/'+field);
    for(const name of ['knowledge-category-tag','knowledge-care-notice']){
     const control=nodes.find(node=>node.className===name);
     if(control)assert.notEqual(control.textContent,englishNodes.find(node=>node.className===name).textContent);
    }
    if(card.geography)assert.equal(nodes.find(node=>node.className==='knowledge-topic').textContent,expected.geographyLabel);
   }
  }
 }
 assert.equal(knowledgeReadingLanguage('zh-TW'),'zh-Hant');
 assert.equal(knowledgeReadingLanguage('zh-CN'),'zh-Hans');
 const card=structuredClone(unrestricted[0]);
 delete card.readingEditions.ja;
 assert.equal(knowledgeCatalogForReading([card],'ja').length,0);
 assert.throws(()=>knowledgeReading(card,'ja'),/KNOWLEDGE_READING_UNAVAILABLE/);
 const invalidLocale={...card,readingEditions:{...card.readingEditions,xx:card.readingEditions.fr}};
 assert.throws(()=>validateKnowledgeCatalog([invalidLocale]),/KNOWLEDGE_CARD_INVALID/);
});
