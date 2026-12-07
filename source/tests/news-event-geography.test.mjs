import test from 'node:test';
import assert from 'node:assert/strict';
import {newsEventTier,newsSourceEventTier} from '../.build/src/iceo/news-event-geography.js';
import {groupNewsStories} from '../.build/src/iceo/news-story.js';
import {newsCard} from '../.build/src/local/service.js';
import {findCity} from '../.build/src/local/cities.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {article,local,hash} from './fixtures/news-corpus.mjs';

const city=findCity('683506'),oxford='Counter-terrorism police investigate posting of suspicious package to Oxfordshire barracks';
const global=(title,extra={})=>({kind:'global',card:{...article(54),title,...extra}});
const cityTier=(title,extra)=>newsSourceEventTier(global(title,extra),city,'RO');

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
