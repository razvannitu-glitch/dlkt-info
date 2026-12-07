import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NewsPageService} from '../source/.build/src/iceo/news-page.js';
import {CITY_NEWS_FEEDS} from '../source/.build/src/local/news-policy.js';
import {CorpusMemoryStore,epoch} from '../source/tests/fixtures/news-corpus.mjs';

/** Real browser, packaged reader modules and a fixed observed three-source corpus. */
export async function verifyReviewedEventBrief({openIsolated,origin,evaluate,loaded}){
 const fixture=JSON.parse(readFileSync(new URL('../source/tests/fixtures/worksite-fire-originals.json',import.meta.url),'utf8'));
 const {a:article,city}=fixture.local,now=Date.parse(article.checkedAt)+1001;
 const sources=CITY_NEWS_FEEDS.map(feed=>({sourceId:feed.id,publisher:feed.publisher,feedUrl:feed.endpoint,termsUrl:feed.termsUrl,
  state:'ready',checkedAt:article.checkedAt,count:Number(feed.id===article.sourceId),rejected:0,error:null}));
 const snapshot={articles:[article],sources};
 const service=new NewsPageService(new CorpusMemoryStore([epoch(fixture.global,[{city,snapshot}],{now})]),'test-only-reviewed-event-brief-source-identity-01234567890123456789',()=>now);
 const edition=await service.read({filter:'03000000',language:'fr',cityId:city.id,countryCode:'RO',sourceScope:'all',cursor:null});
 const item=edition.items.find(value=>value.card.sourceUrl===article.url);
 assert.equal(item?.story?.sourceTotal,3);
 const template=readFileSync(new URL('../source/public/iceo.html',import.meta.url),'utf8').match(/<template id="card-template">[\s\S]*?<\/template>/u)[0];
 const session=await openIsolated();
 try{
  await session.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await session.call('Page.navigate',{url:origin+'/about.html?lang=fr'});
  await loaded(session.call);
  const results=await evaluate(session.call,'('+inspectReviewedEvent.toString()+')('+JSON.stringify({city,edition,item,now,template})+')');
  for(const result of results.results){
   assert.deepEqual(result,{title:results.brief.title,summary:results.brief.summary,credit:results.brief.credit,language:true,
    originalWasMoved:true,attributedOnce:true,supported:true,sourceLink:true,ownHeading:true,photoLayout:true});
  }
  assert.deepEqual(results.localOriginalLanguages,['ro:no','ro:no']);
  assert.deepEqual(results.originalTranslation,{controls:3,opened:0,clicked:1,exact:true});
  assert.deepEqual(results.pressReview,[
   {citation:'SURSA: Spotmedia.ro',visibleAhead:true,original:true,reference:true,credit:true},
   {citation:'SURSA: DESCOPERA.ro',visibleAhead:true,original:true,reference:true,credit:true},
  ]);
  assert.deepEqual(results.renewed,results.brief);assert.equal(results.corrected,null);assert.equal(results.noContext,null);assert.equal(results.stale,null);
  assert.equal(results.sameLanguage,null);assert.equal(results.expired,null);
  return {originals:item.story.sourceTotal,layouts:results.results.length,originalTranslation:results.originalTranslation,renewedEvidence:true,correctedEvidenceWithdrawn:true};
 }finally{await session.close();}
}
async function inspectReviewedEvent({city,edition,item,now,template}){
 const page=new DOMParser().parseFromString(template,'text/html');
 document.body.append(document.importNode(page.querySelector('template'),true));
 const realClock=Date.now,realFetch=window.fetch;
 Date.now=()=>now;window.fetch=()=>{throw Error('Event brief made a network request');};
 try{
  const {prepareReviewedEventBriefs,reviewedEventBrief}=await import('/reviewed-event-briefs.js');
  const {presentReviewedEventBrief,newsStorySourcesNode,reviewedBriefForCurrentSources}=await import('/news-story-browser.js');
  const {localCardNode}=await import('/local-card-node.js');
  const {createEditorialTranslationReader}=await import('/editorial-translation-reader.js');
  const {integratePhotoHeadline}=await import('/card-photo-browser.js');
  await prepareReviewedEventBriefs([item],'fr');
  const brief=reviewedEventBrief(item,'fr',now);
  if(!brief)throw Error('Reviewed three-source fixture did not match');
  const results=[],localOriginalLanguages=[];let originalTranslation;
  for(const kind of ['local','global']){
   let node,source;
   if(kind==='local'){source=item.card;node=localCardNode(source,city,now,{photos:false});}
   else{
    source=item.story.related[0].card;
    node=document.querySelector('#card-template').content.querySelector('article').cloneNode(true);
    const heading=node.querySelector('h3'),original=document.createElement('a');
    original.href=source.sourceUrl;original.textContent=source.title;heading.append(original);
    node.querySelector('.card-meta .card-publisher').textContent=source.publisher;
    node.querySelector('.card-context').textContent=source.summary??'';
    node.querySelector('.source-link').href=source.sourceUrl;
    const figure=document.createElement('figure'),frame=document.createElement('div');
    frame.className='card-photo-frame';figure.append(frame);node.prepend(figure);
    integratePhotoHeadline(figure,heading,node.querySelector('header'));
   }
   const requests=[];
   const reader=kind==='local'?createEditorialTranslationReader({host:node,locale:'fr',enabled:true,automatic:true,
    branding:{badgeUrl:'/google-translate-attribution.png',nightBadgeUrl:'/google-translate-attribution-night.png',noticeUrl:'/translation-notice.html'},
    fetcher:async url=>{requests.push(new URL(url,location.href));return new Response(null,{status:503});},
   }):null;
   const drawer=newsStorySourcesNode(item,edition,'fr',city,(row,member,receipt)=>reader?.register(row,member,receipt.epoch,'on-request'));
   if(!drawer)throw Error('Missing reviewed group disclosure');
   presentReviewedEventBrief(node,brief,'fr');
   const evidence=node.querySelector(':scope > .evidence');evidence.before(drawer);
   document.body.append(node);
   const heading=node.querySelector('[data-event-brief-field="title"]'),summary=node.querySelector('[data-event-brief-field="summary"]');
   const credited=node.querySelector('[data-event-brief-credit]');
   const links=[...drawer.querySelectorAll('.news-story-sources-list a')].map(link=>link.href);
   const supported=[item,...item.story.related].every(member=>links.includes(member.card.sourceUrl));
   const originalWasMoved=evidence.textContent.includes(source.title)&&evidence.textContent.includes(source.publisher);
   if(kind==='local')for(const field of ['title','summary']){
    const original=evidence.querySelector('[data-editorial-original-field="'+field+'"]');
    localOriginalLanguages.push(original?.lang+':'+original?.getAttribute('translate'));
   }
   const sourceLink=node.querySelector('.card-content .source-link');
   results.push({
    title:heading?.innerText,summary:summary?.innerText,credit:credited?.innerText,
    language:[heading,summary,credited].every(part=>part?.lang==='fr'),
    originalWasMoved,attributedOnce:!node.innerText.includes(source.title),supported,
    sourceLink:sourceLink?.href===source.sourceUrl,ownHeading:heading?.querySelector('a')===null,
    photoLayout:kind==='local'||Boolean(heading?.closest('.card-photo-headline')),
   });
   if(reader){
    reader.afterRender();drawer.open=true;
    const rows=[...drawer.querySelectorAll('li')];
    const buttons=rows.map(row=>row.querySelector('button[data-editorial-translation-open]')).filter(button=>button&&!button.hidden);
    for(const row of rows){
     row.scrollIntoView({block:'center'});
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }
    const opened=requests.length;
    buttons[1]?.click();await Promise.resolve();
    originalTranslation={controls:buttons.length,opened,clicked:requests.length,exact:requests[0]?.searchParams.get('id')===item.story.related[0].card.id};
    reader.dispose();
   }
   node.remove();
  }
  // Single-source press reviews retain their linked citation outside the closed evidence.
  const {pressReviewCitation}=await import('/source-links.js'),pressReview=[];
  for(const url of ['https://spotmedia.ro/stiri/revista-presei','https://www.descopera.ro/dnews/12345678-revista-presei']){
   const node=document.querySelector('#card-template').content.querySelector('article').cloneNode(true);
   const original=node.querySelector('h3'),citation=pressReviewCitation(url);
   original.textContent='Titlu de la publicatie';original.lang='ro';original.setAttribute('translate','no');
   const credit=document.createElement('a');credit.className='publisher-citation';credit.href=citation.homeUrl;credit.textContent=citation.label;original.before(credit);
   node.querySelector('.card-content .source-link').href=url;
   const sourceCredit=brief.credit+' · D’après '+new URL(url).hostname;
   const record={...brief,credit:sourceCredit,references:[url,'https://evidence.example.org/survey','javascript:alert(1)','/relative','https://evidence.example.org/survey']};
   presentReviewedEventBrief(node,record,'fr');document.body.append(node);
   const title=node.querySelector('[data-event-brief-field="title"]'),evidence=node.querySelector(':scope > .evidence');
   const references=[...evidence.querySelectorAll('[data-event-brief-references] a')];
   pressReview.push({citation:credit.textContent,visibleAhead:!credit.closest('details')&&Boolean(credit.compareDocumentPosition(title)&Node.DOCUMENT_POSITION_FOLLOWING),
    original:evidence.contains(original)&&original.lang==='ro'&&node.querySelector('.card-content .source-link').href===url,
    reference:references.length===1&&references[0].href==='https://evidence.example.org/survey'&&references[0].textContent==='evidence.example.org',
    credit:node.querySelector('[data-event-brief-credit]').textContent===sourceCredit&&!node.querySelector('details.news-story-sources')});
   node.remove();
  }
  const later=Date.parse(edition.expiresAt)+1000,fresh=structuredClone(item),when=new Date(later).toISOString(),until=new Date(later+60000).toISOString();
  for(const source of [fresh,...fresh.story.related]){
   if(source.kind==='global')source.card.observedAt=when;
   else{source.card.checkedAt=when;source.card.validTo=until;source.card.news.checkedAt=when;source.card.news.validUntil=until;}
  }
  const next={...edition,revision:edition.revision+1,generatedAt:when,startedAt:when,expiresAt:until,items:[fresh]};
  await prepareReviewedEventBriefs([fresh],'fr');
  const renewed=reviewedBriefForCurrentSources(item,edition,{item:fresh,edition:next},'fr',later);
  const correction=structuredClone(fresh);correction.card.news.summary+=' Correction.';
  await prepareReviewedEventBriefs([correction],'fr');
  const corrected=reviewedBriefForCurrentSources(item,edition,{item:correction,edition:next},'fr',later);
  const noContext=reviewedBriefForCurrentSources(item,edition,null,'fr',later);
  const stale=reviewedBriefForCurrentSources(item,edition,{item,edition},'fr',later);
  return {results,localOriginalLanguages,originalTranslation,pressReview,brief,renewed,corrected,noContext,stale,sameLanguage:reviewedEventBrief(item,'ro',now),expired:reviewedEventBrief(item,'fr',Date.parse(edition.expiresAt)+86400000)};

 }finally{Date.now=realClock;window.fetch=realFetch;}
}
