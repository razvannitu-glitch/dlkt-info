import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareReviewedEventBriefs,reviewedEventBrief,reviewedEvidenceDigest} from '../source/.build/src/iceo/reviewed-event-briefs.js';
import {newsOriginalLanguage} from '../source/.build/src/iceo/news-page-contracts.js';
import {isWithdrawnNewsUrl} from '../source/.build/src/iceo/news-sources.js';

// The editor supplies the wording and evidence. This tool binds that review to
// the precise original fields in a captured edition. It never fetches or publishes.
function checkedText(value,limit) {
 if(typeof value!=='string'||value!==value.trim()||value.length===0||value.length>limit||/[\u0000-\u001f\u007f]/u.test(value))throw Error('Invalid editorial text');
 return value;
}
function httpsUrl(value) {
 const url=new URL(checkedText(value,3000));
 if(url.protocol!=='https:'||url.username||url.password||url.port)throw Error('Invalid evidence URL');
 return value;
}

export async function bindReviewedReadings(pages,drafts) {
 if(!Array.isArray(pages)||!Array.isArray(drafts)||!pages.length||!drafts.length)throw Error('Expected edition pages and reviewed copy');
 const originals=new Map(),output=[],seen=new Set();
 for(const page of pages){
  if(!Array.isArray(page?.items)||page.language!=='fr'||!page.epoch)throw Error('Expected a captured French edition');
  for(const item of page.items){
   if(item.story||isWithdrawnNewsUrl(item.card.sourceUrl))continue;
   const key=item.kind==='local'?'local:'+item.card.id:'article:'+item.card.id;
   if((item.kind!=='local'&&item.kind!=='global')||item.key!==key)throw Error('Invalid original identity');
   const url=httpsUrl(item.card.sourceUrl),digest=await reviewedEvidenceDigest([item]),prior=originals.get(url);
   if(prior&&(prior.key!==key||prior.evidenceSha256!==digest))throw Error('Conflicting source revisions: '+url);
   originals.set(url,{key,url,evidenceSha256:digest});
  }
 }
 for(const draft of drafts){
  const url=httpsUrl(draft.url),source=originals.get(url);
  if(!source||seen.has(url))throw Error('Missing or repeated singleton: '+url);
  seen.add(url);
  const title=checkedText(draft.title,300),summary=checkedText(draft.summary,1000);
  if(title===summary||!Array.isArray(draft.evidence)||!draft.evidence.length)throw Error('Missing distinct summary or evidence: '+url);
  const evidence=draft.evidence.map(entry=>({url:httpsUrl(entry.url),note:checkedText(entry.note,400)}));
  const links=new Set(evidence.map(entry=>entry.url));
  if(!links.has(url)||links.size!==evidence.length)throw Error('Source evidence is missing or duplicated: '+url);
  const revision='fr-'+createHash('sha256').update(JSON.stringify({key:source.key,digest:source.evidenceSha256,title,summary,evidence})).digest('hex').slice(0,24);
  output.push({...source,revision,title,summary,evidence});
 }
 return output.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
}

export async function pendingFrenchOriginals(pages) {
 const result=new Map();
 for(const page of pages){
  const now=Date.parse(page.startedAt);
  if(!Number.isFinite(now)||!Array.isArray(page.items)||page.language!=='fr')throw Error('Expected a dated French edition');
  await prepareReviewedEventBriefs(page.items,'fr');
  for(const item of page.items){
   if(item.story||isWithdrawnNewsUrl(item.card.sourceUrl)||reviewedEventBrief(item,'fr',now))continue;
   const source=item.kind==='local'?item.card.news:item.card;
   const language=newsOriginalLanguage(item);
   if(language==='fr'&&source?.summary)continue;
   const digest=await reviewedEvidenceDigest([item]);
   result.set(digest,{url:item.card.sourceUrl,publisher:item.card.publisher,sourceLanguage:language,
    originalHasSummary:Boolean(source?.summary),evidenceSha256:digest});
  }
 }
 return [...result.values()];
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2);
 const help='Usage: node scripts/prepare-reviewed-readings.mjs [--pending captured-pages.json | captured-pages.json reviewed-copy.json]';
 if(args.length!==2)throw Error(help);
 const pending=args[0]==='--pending';
 const pageData=JSON.parse(readFileSync(pending?args[1]:args[0],'utf8'));
 const pages=Array.isArray(pageData)?pageData:[pageData];
 const result=pending?await pendingFrenchOriginals(pages):await bindReviewedReadings(pages,JSON.parse(readFileSync(args[1],'utf8')));
 process.stdout.write(JSON.stringify(result,null,2)+'\n');
}
