import test from 'node:test';
import assert from 'node:assert/strict';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as browser from '../public/news-taxonomy.js';
import * as editorial from '../.build/src/iceo/editorial-categories.js';
import * as publicEditorial from '../public/editorial-categories.js';
import {CATEGORIES} from './fixtures/news-corpus.mjs';

const modules=[compiled,browser],editorials=[editorial,publicEditorial];
const url='https://www.bbc.com/news/articles/controlled-quotation-context';
const card=(title,sourceIds=['news-unclassified'],topic='other')=>({title,sourceUrl:url,sourceIds,topic});
const withSections=(title,sections,sourceUrl=url)=>({...card(title),sourceUrl,
 articleSubject:{basis:'publisher-jsonld',articleUrl:sourceUrl,sections,keywords:[]}});
const quotationPairs=[['"','"'],['„','”'],['“','”'],['„','“'],['«','»'],["'","'"],['‘','’'],['「','」'],['『','』']];

test('a quotation alone cannot select any of the 17 news categories across supported quotation styles',()=>{
 const subjects=Object.entries(CATEGORIES).filter(([category])=>category!=='other');
 assert.equal(subjects.length,17);
 for(const api of modules)for(const [category,headline] of subjects){
  assert.equal(api.classifyNewsSubject(headline,url)?.category,category,'unquoted independent subject control');
  for(const [open,close] of quotationPairs)for(const title of [open+headline+close,'A participant said '+open+headline+close]){
   const original=card(title),before=JSON.stringify(original);
   assert.equal(api.classifyNewsSubject(title,url),null,JSON.stringify({category,title}));
   assert.equal(api.classifyEvidenceCard(original),null,JSON.stringify({category,title}));
   assert.equal(JSON.stringify(original),before);
  }
 }
});

test('independent narrative outside a quote preserves every category without letting incidental terms outrank it',()=>{
 for(const api of modules)for(const [category,headline] of Object.entries(CATEGORIES).filter(([key])=>key!=='other'))
  for(const quote of ['hospital','quarterly profits','war in Europe','earthquake','prime minister','football']){
   const title=headline+'; a participant said “'+quote+'”';
   assert.equal(api.classifyNewsSubject(title,url)?.category,category,title);
  }
});

test('precise bound sections still classify fully quoted or malformed headlines and outrank broad keywords',()=>{
 for(const api of modules)for(const definition of api.NEWS_CATEGORIES){
  for(const title of ['“A statement without independent subject context”','An unfinished quotation “hospital']){
   const value=withSections(title,[definition.iptcLabel]);
   value.articleSubject.keywords=['Sport','Health'];
   assert.deepEqual(api.classifyEvidenceCard(value),{category:definition.id,basis:'publisher-metadata'});
  }
 }
 for(const api of modules){
  assert.deepEqual(api.classifyNewsSubject('“A statement”','https://www.bbc.com/health/articles/controlled-report'),
   {category:'07000000',basis:'publisher-section'});
  assert.equal(api.classifyEvidenceCard(withSections('“hospital”',['Unknown Desk'])),null);
 }
});

test('conflicting precise sections stop fallback instead of being overwritten by headline or discovery vocabulary',()=>{
 for(const api of modules){
  const categories=api.NEWS_CATEGORIES;
  for(let left=0;left<categories.length;left++)for(let right=left+1;right<categories.length;right++){
   const value={...withSections('Hospitals receive new vaccines',[categories[left].iptcLabel,categories[right].iptcLabel]),
    sourceIds:['news-health'],topic:'health'};
   assert.equal(api.classifyEvidenceCard(value),null,JSON.stringify(value.articleSubject.sections));
  }
  assert.equal(api.classifyEvidenceCard(withSections('Retail Medicine',['Health','Business'])),null,
   'the care-delivery exception cannot conceal a verified section conflict');
  const unbound=withSections('Hospitals receive new vaccines',['Health','Sport']);
  unbound.articleSubject.articleUrl=url+'-another';
  assert.deepEqual(api.classifyEvidenceCard(unbound),{category:'07000000',basis:'headline'},
   'unbound metadata is ignored, not promoted into a verified conflict');
 }
});

test('legacy discovery and saved-interest projections cannot restore a category supplied only by quoted words',()=>{
 for(const sourceIds of [['news-health'],['news-business'],['news-world'],['news-technology'],['news-health','news-business']]){
  const title='A participant said “hospitals report quarterly profits during war”';
  const value=card(title,sourceIds,sourceIds[0].slice(5)),before=JSON.stringify(value);
  for(const api of modules)assert.equal(api.classifyEvidenceCard(value),null);
  for(const api of editorials){
   assert.equal(api.classifyNewsHeadline(title,url),null);
   assert.equal(api.classifyEditorialCard(value),null);
   assert.equal(api.editorialInterestTopic(value),'other');
   for(const id of sourceIds)assert.ok(api.contradictedHeadlineHints(title).includes(id.slice(5)));
  }
  assert.equal(JSON.stringify(value),before);
 }
 for(const api of editorials){
  const value=card('Football team responds to “hospital” claim',['news-health'],'health');
  assert.equal(api.classifyEditorialCard(value)?.category,'sport');
  assert.equal(api.editorialInterestTopic(value),'sport');
 }
});

test('publisher-wide specialist defaults cannot resurrect a masked subject but explicit narrative and sections remain usable',()=>{
 const specialist='https://www.pcgamer.com/news/controlled-quote';
 for(const api of modules){
  assert.equal(api.classifyNewsSubject('A participant said “hospital”',specialist),null);
  assert.equal(api.classifyNewsSubject('“A new announcement”',specialist),null);
  assert.equal(api.classifyNewsSubject('A PlayStation video game launches after “hospital” remarks',specialist)?.category,'10000000');
 }
 for(const api of editorials){
  assert.equal(api.classifyNewsHeadline('A participant said “hospital”',specialist),null);
  assert.equal(api.classifyNewsHeadline('A new announcement',specialist),'gaming','existing unquoted specialist policy remains unchanged');
  assert.equal(api.classifyNewsHeadline('A new announcement',specialist,{publisherFallback:false}),null);
 }
});

test('real medicine, financial reports, disasters, crimes and fictional titles retain independent context',()=>{
 const examples=[
  ['„Hospital” premieres at a film festival','01000000'],
  ['New PlayStation trailer for „Grand Theft Auto VI”','10000000'],
  ['Police investigate theft during the „Grand Theft Auto VI” launch','02000000'],
  ['GP surgery faces a “tsunami” of requests','07000000'],
  ['Tsunami hits a hospital that described demand as “overwhelming”','03000000'],
  ['A company reports quarterly earnings after a “war” of words','04000000'],
  ['Hospitals receive vaccines after a “financial crisis” speech','07000000'],
  ['„Retail Medicine”, spune actorul despre noul film','01000000'],
  ['A football team celebrates after “profit” remarks','15000000'],
 ];
 for(const api of modules)for(const [title,category] of examples)assert.equal(api.classifyNewsSubject(title,url)?.category,category,title);
 for(const api of modules)assert.deepEqual(api.classifyNewsSubject('Retail Medicine','https://www.thehindu.com/business/controlled-report'),
  {category:'07000000',basis:'headline'},'the existing explicit care-delivery exception is preserved');
});

test('apostrophes, contractions, possessives and measurements are not opening quotations',()=>{
 const headlines=["Hospital's patients receive vaccines","Football players' salaries are discussed","Tennis player O'Neill responds",
  'Hospital’s patients receive vaccines','A hospital receives a 20" monitor',"Don't miss the football match"];
 for(const api of editorials)for(const title of headlines)assert.equal(api.headlineSubjectText(title),title,title);
 for(const api of modules){
  assert.equal(api.classifyNewsSubject(headlines[0],url)?.category,'07000000');
  assert.equal(api.classifyNewsSubject(headlines[1],url)?.category,'15000000');
  assert.equal(api.classifyNewsSubject(headlines[2],url)?.category,'15000000');
 }
 for(const api of modules)for(const title of ["A participant said 'We don't need hospitals'",'A participant said ‘We don’t need hospitals’'])
  assert.equal(api.classifyNewsSubject(title,url),null,title);
});

test('unmatched opening quotes abstain and removed spans cannot create a subject phrase across their boundary',()=>{
 for(const api of modules){
  for(const open of ['"','„','“','«',"'","‘",'「','『']){
   const title='A participant said '+open+'hospital';
   assert.equal(api.classifyNewsSubject(title,url),null,title);
   assert.equal(api.classifyEvidenceCard(card(title,['news-health'],'health')),null,title);
  }
  assert.equal(api.classifyNewsSubject('artificial “unrelated words” intelligence',url),null);
  assert.equal(api.classifyNewsSubject('stock “unrelated words” market',url),null);
 }
 for(const api of editorials){
  assert.equal(api.headlineSubjectText('artificial “unrelated words” intelligence'),'artificial  .  intelligence');
  assert.equal(api.headlineSubjectText('A participant said “hospital'),'');
 }
});


test('plural possessives inside single quotations cannot expose the remainder as independent medical context',()=>{
 const titles=[
  "A participant said 'the players' hospital treatment is private'",
  'A participant said ‘the players’ hospital treatment is private’',
  "A participant said 'the players' new medicine is private'",
 ];
 for(const title of titles){
  for(const api of editorials){
   assert.equal(api.headlineSubjectText(title),'',title);
   assert.equal(api.classifyNewsHeadline(title,url),null,title);
   assert.equal(api.editorialInterestTopic(card(title,[],'health')),'other',title);
  }
  for(const api of modules)assert.equal(api.classifyEvidenceCard(card(title,['news-health'],'health')),null,title);
 }
 for(const api of editorials){
  assert.equal(api.classifyNewsHeadline("'A report' followed by 'a statement' about football",url),'sport');
  assert.equal(api.classifyNewsHeadline("'A report' on O'Neill and football",url),'sport');
 }
});

test('Japanese quotations work beside continuous script and retain independent narrative after closing',()=>{
 const sourceUrl='https://www.bbc.com/japanese/articles/controlled-quote';
 for(const [open,close] of [['「','」'],['『','』']]){
  for(const api of modules){
   assert.equal(api.classifyNewsSubject('参加者は'+open+'病院'+close+'と述べた',sourceUrl),null);
   assert.equal(api.classifyNewsSubject(open+'戦争'+close+'について病院が説明した',sourceUrl)?.category,'07000000');
  }
  for(const api of editorials){
   assert.equal(api.classifyNewsHeadline('参加者は'+open+'病院'+close+'と述べた',sourceUrl),null);
   assert.equal(api.classifyNewsHeadline(open+'戦争'+close+'について病院が説明した',sourceUrl),'health');
  }
 }
});

test('reviewed language editions preserve independent narrative through discovery, editorial reading and saved interests',()=>{
 const examples=[
  ['fr','Les hôpitaux reçoivent des vaccins après des propos « guerre »'],
  ['es','Los hospitales reciben vacunas tras unas palabras « guerra »'],
  ['de','Krankenhäuser erhalten Impfstoffe nach der Aussage „Krieg“'],
  ['pt-br','Hospitais recebem vacinas após a declaração « guerra »'],
  ['pt-002','Hospitais recebem vacinas após a declaração « guerra »'],
  ['ar','المستشفيات تستقبل المرضى بعد تصريح « الحرب »'],
  ['japanese','病院がワクチンを受け取った後に「戦争」と述べた'],
 ];
 for(const [language,title] of examples){
  const sourceUrl='https://www.bbc.com/'+language+'/articles/controlled-context';
  for(const sourceIds of [['news-world'],['news-world','news-health'],[]]){
   const value={...card(title,sourceIds,'world'),sourceUrl},before=JSON.stringify(value);
   for(const api of editorials){
    assert.equal(api.classifyNewsHeadline(title,sourceUrl),'health',language);
    assert.equal(api.classifyEditorialCard(value)?.category,'health',language);
    assert.equal(api.editorialCategory(value),'health',language);
    assert.equal(api.editorialInterestTopic(value),'health',language);
    assert.equal(api.contradictedHeadlineHints(title,sourceUrl).includes('health'),false,language);
    assert.equal(api.contradictedHeadlineHints(title,sourceUrl).includes('world'),true,language);
   }
   for(const api of modules)assert.equal(api.classifyEvidenceCard(value)?.category,'07000000',language);
   assert.equal(JSON.stringify(value),before);
  }
 }
 for(const api of editorials){
  const title='Une personne déclare « hôpital »',value=card(title,['news-health'],'health');
  for(const sourceUrl of ['https://www.bbc.com/fr/sante/articles/context','https://www.pcgamer.com/fr/articles/context','not a URL']){
   assert.equal(api.classifyEditorialCard({...value,sourceUrl}),null,sourceUrl);
   assert.equal(api.editorialInterestTopic({...value,sourceUrl}),'other',sourceUrl);
  }
  const {sourceUrl:discarded,...withoutUrl}=value;
  assert.equal(api.classifyEditorialCard(withoutUrl),null);
  assert.equal(api.classifyEditorialCard({...withoutUrl,title:'Football after « hospital » remarks'})?.category,'sport');
 }
});

test('political realignment retains independent context without using quoted slogans or physical directions',()=>{
 for(const api of editorials){
  for(const title of [
   'Fair-weather Silicon Valley pivots away from the right after blue wave: ‘I’m not Maga’',
   'The electorate shifts to the left following a red wave: “hospital”',
   'The movement swings towards the centre after a blue wave: “profit”',
  ]){
   assert.equal(api.classifyNewsHeadline(title,url),'public-affairs',title);
   assert.equal(api.classifyEditorialCard(card(title,['news-weather'],'weather'))?.category,'public-affairs',title);
  }
  for(const title of [
   'A cursor shifts to the right following a blue wave in a diagram: “government”',
   'A boat pivots away from the right after a blue wave: “election”',
   'The movement pivots to the right: “hospital”',
   'A blue wave approaches: “government”',
  ])assert.equal(api.classifyNewsHeadline(title,url),null,title);
 }
});


test('nested and mixed quotation ambiguity never releases quoted medical terms into narrative',()=>{
 const examples=[
  "A participant said 'the players' \"private\" hospital treatment is confidential'",
  'A participant said ‘the players’ “private” hospital treatment is confidential’',
  'A participant said ‘the players’ \'private\' hospital treatment is confidential’',
  'A participant said „the “private” hospital treatment is confidential”',
  'A participant said "the "private" hospital treatment is confidential"',
 ];
 for(const title of examples){
  for(const api of editorials){
   assert.equal(api.headlineSubjectText(title),'',title);
   assert.equal(api.classifyNewsHeadline(title,url),null,title);
   assert.equal(api.classifyEditorialCard(card(title,['news-health'],'health')),null,title);
   assert.equal(api.editorialInterestTopic(card(title,[],'health')),'other',title);
  }
  for(const api of modules){
   assert.equal(api.classifyNewsSubject(title,url),null,title);
   assert.equal(api.classifyEvidenceCard(card(title,['news-health'],'health')),null,title);
   assert.deepEqual(api.classifyEvidenceCard(withSections(title,['Sport'])),
    {category:'15000000',basis:'publisher-metadata'},'independent metadata still works');
  }
 }
 for(const api of editorials){
  assert.equal(api.classifyNewsHeadline('Football after ‘a statement’ and “another statement”',url),'sport');
  assert.equal(api.classifyNewsHeadline('Football after « a “nested” statement »',url),'sport');
  assert.equal(api.classifyNewsHeadline('参加者は"病院"と述べた','https://www.bbc.com/japanese/articles/context'),null);
 }
});


test('valid measurements and successive ASCII quotations retain real narrative regardless of order or continuous-script punctuation',()=>{
 const medical=[
  'After "upgrade", a hospital receives a 20" monitor',
  'A hospital receives a 20" monitor after "upgrade"',
  'After "upgrade" and “review”, a hospital receives a 20" monitor',
 ];
 for(const title of medical){
  for(const api of editorials){
   assert.equal(api.classifyNewsHeadline(title,url),'health',title);
   assert.equal(api.classifyEditorialCard(card(title,['news-world'],'world'))?.category,'health',title);
  }
  for(const api of modules)assert.equal(api.classifyNewsSubject(title,url)?.category,'07000000',title);
 }
 const japanese='https://www.bbc.com/japanese/articles/context';
 for(const title of ['病院が"声明"と"説明"を公開した','病院が"説明。"と述べた','病院が"説明！"と"声明？"を公開した']){
  for(const api of editorials){
   assert.equal(api.classifyNewsHeadline(title,japanese),'health',title);
   assert.equal(api.classifyEditorialCard({...card(title,['news-world'],'world'),sourceUrl:japanese})?.category,'health',title);
  }
  for(const api of modules)assert.equal(api.classifyNewsSubject(title,japanese)?.category,'07000000',title);
 }
 for(const api of modules)assert.equal(api.classifyNewsSubject('参加者は"病院。"と"治療"を述べた',japanese),null);
});
