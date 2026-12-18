import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {groupStories,storyThreadKey} from '../.build/src/iceo/story-grouping.js';
import {groupStories as inBrowser,storyThreadKey as browserKey} from '../public/story-grouping.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../public/news-page-contracts.js';
import {epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
import {findCity} from '../.build/src/local/cities.js';
const capture=JSON.parse(readFileSync(new URL('./evidence/world-cup-broadcast-rights.json',import.meta.url)));
const [full,brief]=capture.cards;
test('confirmed US football broadcast award retains both original links across the UTC date boundary',async()=>{
 const raw=JSON.stringify(capture);
 for(const group of [groupStories,inBrowser]){
  for(const rows of [[full,brief],[brief,full]]){
   const grouped=group(rows,()=>1);assert.equal(grouped.length,1);
   const item=grouped[0];assert.equal(item.basis,'shared-event');assert.equal(item.card,full);
   assert.deepEqual(item.related,[brief]);assert.equal(item.key,storyThreadKey(full));assert.equal(item.key,browserKey(full));
  }
 }
 const at=Date.parse(capture.startedAt),city=findCity('683506');
 const service=new NewsPageService(new CorpusMemoryStore([epoch(capture.cards,[],{now:Date.parse(capture.generatedAt)})]),'sports-rights-isolated-test-key-'.repeat(3),()=>at);
 const page=await service.read({cityId:city.id,countryCode:'RO',cityConfirmed:true,language:'ro',sourceScope:'all',filter:'all',period:'recent',cursor:null,geographicHome:true,pageLease:true,positionLease:true});
 assert.equal(page.total,1);assert.equal(page.articleTotal,2);assert.ok(validNewsPage(page,at,city));
 assert.deepEqual([page.items[0].card.sourceUrl,page.items[0].story.related[0].card.sourceUrl],capture.cards.map(x=>x.sourceUrl));
 assert.equal(JSON.stringify(capture),raw);
});
test('the identities are data driven, preserving both editions and the winning broadcast network',()=>{
 const update=card=>({...card,title:card.title.replace('Netflix','OtherTV').replace('2030','2038').replace('2034','2042')});
 assert.equal(groupStories([update(full),update(brief)]).length,1);
 assert.notEqual(storyThreadKey(update(full)),storyThreadKey(full));
});
test('different sports, territories, contract terms, unconfirmed reports and conflicting divisions stay separate',()=>{
 const wrong='https://www.bbc.com/sport/cricket/articles/cmy9771elvwjo';
 for(const candidate of [
  ...['2030:2038','2034:2038','US:Canada','Netflix:OtherTV','Netflix:Netflix may','wins:denies winning','wins:lost','rights to show:radio rights to show','rights to show:highlights rights to show','tournaments:qualifiers'].map(pair=>{
   const [before,after]=pair.split(':');return {...brief,title:brief.title.replace(before,after)};
  }),
  {...brief,summary:'The report was denied.'},{...brief,title:brief.title+'?'},{...brief,topic:'culture'},
  {...brief,date:'2026-12-13T23:09:32.357Z'},{...brief,sourceState:'stale'},{...brief,publisher:'Unrelated'},
  {...brief,sourceUrl:wrong,identity:wrong},{...brief,identity:wrong},
 ])assert.equal(groupStories([full,candidate]).length,2,candidate.title);
 const url=full.sourceUrl.replace('71829894','71829895');
 const women={...full,title:full.title.replace('men’s','women’s'),sourceUrl:url,identity:url,id:'e'.repeat(24)};
 for(const rows of [[full,women,brief],[brief,women,full]])assert.equal(groupStories(rows).length,3);
});
