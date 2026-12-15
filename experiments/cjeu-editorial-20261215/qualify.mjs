import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {readOfficialRelease,verifyProducerManifest} from '../../scripts/qa-live-reader.mjs';
import {publicCity,publicJson} from '../../scripts/qa-public-city.mjs';
import {walkReadingEdition} from '../../scripts/qa-edition-readings.mjs';
import {READING_CAPTURE_VERSION,validateReadingEditionCapture} from '../../scripts/reading-edition-capture.mjs';
import {normalizeNewsEditionContext,newsEditionPageQuery,matchesNewsEditionContext} from '../../source/public/news-edition-context.js';
import {NEWS_MAX_RESPONSE_BYTES,validNewsPage} from '../../source/public/news-page-contracts.js';
import {reviewedEvidenceDigest} from '../../source/.build/src/iceo/reviewed-event-briefs.js';
import {preflightMultilingualCandidates,buildMultilingualCatalogs} from '../../scripts/prepare-reviewed-readings.mjs';
import {LOCALES} from '../../source/public/i18n-locale.js';

const [destination,prior]=process.argv.slice(2);
assert.match(prior??'',/^[a-f0-9]{40}$/u);
const story=JSON.parse(readFileSync(new URL('./story.json',import.meta.url),'utf8'));
assert.deepEqual(new Set(story.readings.map(row=>row.locale)),new Set(LOCALES.map(row=>row.code)));
const release=await readOfficialRelease(process.env.DLKT_QA_DEPLOYED_SHA);
const manifest=readFileSync(new URL('../../source/RELEASE-'+release.version+'.json',import.meta.url));
verifyProducerManifest(release,manifest);
const city=await publicCity('683506');
// Audit the exact active recent all-source selection and signed position lease;
// no shortcut through the old transport and no requests to a translation provider.
const context=normalizeNewsEditionContext({language:'ro',cityId:city.id,city,countryCode:city.countryCode,cityConfirmed:true,
  geographicHome:true,filter:'all',period:'recent',sourceScope:'all',selection:'browse',pageLease:true,positionLease:true});
assert.ok(context);
const pages=[];
const readPage=async cursor=>{
 const page=await publicJson('/api/news-page?'+newsEditionPageQuery(context,cursor),NEWS_MAX_RESPONSE_BYTES);
 assert.ok(validNewsPage(page,Date.now(),city)&&matchesNewsEditionContext(page,context),'PUBLIC_EDITION_CONTEXT');
 return page;
};
const result=await walkReadingEdition(readPage,()=>{},{
 city,readSources:cursor=>publicJson('/api/news-page?'+new URLSearchParams({sources:cursor}),NEWS_MAX_RESPONSE_BYTES),
 onPageReceipt:receipt=>{pages.push(receipt); if(pages.length%10===0)console.log('Verified edition pages:',pages.length);}
});
verifyProducerManifest(await readOfficialRelease(release.gitCommitSha),manifest);
const capture={version:READING_CAPTURE_VERSION,release:{gitCommitSha:release.gitCommitSha,manifestSha256:release.manifestSha256},
 request:newsEditionPageQuery(context,null).toString(),city,pages};
const verified=validateReadingEditionCapture(capture);
let match=null;
for(const record of verified.records){
 for(const [index,item] of record.page.items.entries()){
  const sources=record.completeSources[index];
  if(!sources.some(source=>source.card.sourceUrl===story.url))continue;
  assert.equal(match,null,'AMBIGUOUS_EDITORIAL_SOURCE');
  assert.ok(sources.every(source=>story.evidence.some(reference=>reference.url===source.card.sourceUrl)),'UNREVIEWED_GROUP_MEMBER');
  const original=sources.find(source=>source.card.sourceUrl===story.url);
  assert.equal(original.card.title,"Slovakia's treatment of some Roma children breaches EU law, court rules",'EDITORIAL_ORIGINAL_CHANGED');
  match={key:item.story?.key??item.key,evidenceSha256:await reviewedEvidenceDigest(sources),sourceUrls:sources.map(source=>source.card.sourceUrl)};
 }
}
assert.ok(match,'REVIEWED_EVENT_NOT_IN_CURRENT_EDITION');
const findings=[],selected=[];
for(const reading of story.readings){
 const single={url:story.url,evidenceSha256:match.evidenceSha256,evidence:story.evidence,readings:[reading]};
 const checked=await preflightMultilingualCandidates(capture,[single]);
 findings.push(...checked.findings);
 if(checked.complete)selected.push(...checked.stories[0].readings);
}
// Explicitly independent locale submissions; rejected pairs are not submitted
// and remain unresolved. Never assert full coverage from a partial result.
const previousFor=locale=>JSON.parse(execFileSync('git',['show',prior+':readings/'+locale+'.json'],{encoding:'utf8',maxBuffer:2*1024*1024}));
const catalogs=selected.length?await buildMultilingualCatalogs(capture,[{url:story.url,evidenceSha256:match.evidenceSha256,evidence:story.evidence,readings:selected}],previousFor):{};
const report={scope:'One exact current event, independently submitted per locale, no provider or deployment',release:release.gitCommitSha,
 edition:{epoch:result.epoch,revision:result.revision,events:result.events,originals:result.originals,pages:result.pages,expiresAt:result.expiresAt},
 previousCatalogHead:prior,match,verifiedLocales:selected.map(row=>row.locale),unresolvedLocales:story.readings.filter(row=>!selected.some(value=>value.locale===row.locale)).map(row=>row.locale),
 findings,catalogueSha256:Object.fromEntries(Object.entries(catalogs).map(([locale,catalog])=>[locale,createHash('sha256').update(JSON.stringify(catalog)+'\n').digest('hex')]))};
mkdirSync(destination,{recursive:true});
writeFileSync(join(destination,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
for(const [locale,catalog] of Object.entries(catalogs))writeFileSync(join(destination,locale+'.json'),JSON.stringify(catalog)+'\n',{flag:'wx'});
console.log(JSON.stringify({release:report.release,edition:report.edition,match:report.match,verifiedLocales:report.verifiedLocales,unresolvedLocales:report.unresolvedLocales}));
