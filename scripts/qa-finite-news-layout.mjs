import assert from 'node:assert/strict';
import {sourceLanguage,publisherForNewsUrl} from '../source/.build/src/iceo/news-sources.js';
import {validArchiveCard} from '../source/.build/src/share/archive.js';

/** Isolated synthetic NF layout records. Existing observed group originals are never relabelled. */
export function finiteNfLayoutCards({reports,article,hash,cardContent,newsSources,now}){
 assert.equal(reports.length,3,'layout retains the three original observed group reports');
 assert.ok(reports.every(card=>card.topic==='other'),'the observed raw topic stays unchanged');
 const rows=[
  ['DW','https://www.dw.com/en/controlled-nf-science/a-12505001','Quantum computing research result on a controlled detector','science','13000000'],
  ['BBC','https://www.bbc.com/news/articles/controlled-nf-education-5002','Students receive scholarships for the new school year','work-education','05000000'],
  ['The Guardian','https://www.theguardian.com/business/2026/dec/02/controlled-nf-inflation-5003','Inflation report records price changes across the market','business','04000000'],
  ['Associated Press','https://apnews.com/article/controlled-nf-environment-5004','Wildlife conservation project begins in a protected forest','environment','06000000'],
  ['Al Jazeera','https://www.aljazeera.com/news/2026/12/2/controlled-nf-health-5005','Vaccines reach hospitals under a new public health programme','health','07000000'],
  ['France 24','https://www.france24.com/en/sport/20261202-controlled-nf-football','Football team wins championship in a controlled final','sport','15000000'],
 ];
 const synthetic=rows.map(([publisher,sourceUrl,title,topic,category],index)=>{
  const sourceId=topic==='work-education'?'news-education':'news-'+topic;
  const definition=newsSources.find(source=>source.id===sourceId&&source.topic===topic);assert.ok(definition,'synthetic topic uses an existing source registry binding');
  const card={...article(5001+index,{now,language:'en',category,published:now-30000-index*1000}),
   id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,publisher,title,topic,sourceIds:[definition.id],
   boundary:'Synthetic loopback NF layout fixture. Publisher identity is used only to exercise reviewed source routing; this is not a real article or live source check.',
   attribution:'Synthetic controlled QA fixture; no publication or translation quality evidence.'};
  assert.equal(publisherForNewsUrl(card.sourceUrl)?.label,card.publisher,'synthetic originals use the exact registered publisher identity');
  assert.equal(sourceLanguage(card),'en','synthetic English originals require an existing reviewed language/edition binding');
  card.contentHash=hash(cardContent(card));
  assert.equal(validArchiveCard(card),true,'synthetic '+card.publisher+' record passes the actual archive contract');
  return card;
 });
 return Object.freeze([...reports,...synthetic]);
}

export function assertFiniteNfLayout(page,reports,identity){
 assert.equal(page.selection,'nf');assert.equal(page.total,7);assert.equal(page.filteredTotal,7);assert.equal(page.items.length,7);
 assert.equal(page.articleTotal,9);assert.equal(page.nextCursor,null);
 const keys=page.items.map(item=>identity(item,item.story?.key??item.key));assert.ok(keys.every(Boolean));
 for(const field of ['category','topic','publisher','story'])assert.equal(new Set(keys.map(key=>key[field])).size,7,field+' does not repeat in the rendered NF layout fixture');
 const group=page.items.find(item=>item.story?.sourceTotal===3);assert.ok(group,'the real grouping engine retains one card for the observed group');
 const originals=[group.card,...group.story.related.map(source=>source.card)];
 assert.deepEqual(new Set(originals.map(card=>card.sourceUrl)),new Set(reports.map(card=>card.sourceUrl)));
 for(const report of reports)assert.equal(report.topic,'other','the observed raw topic remains unchanged');
 return group;
}
