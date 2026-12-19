import {REVIEWED_PHOTOS} from '../.build/src/media/reviewed-photos.js';
import {CONTEXT_PHOTOS} from '../.build/src/media/context-photos.js';
import {EDITORIAL_PHOTOS} from '../.build/src/media/editorial-photos.js';
import {worldSourceAtlas} from '../.build/src/iceo/world-source-atlas.js';
import {renderSourceAtlas} from './source-atlas-public.mjs';
import {createPublicBuildReceipt} from '../.build/src/service/public-release-receipt.js';
import {copyFileSync,existsSync,mkdirSync,readdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
const PROJECT='prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P';
/** Curate the public surface in an isolated deployment directory, never the working repository. */
export function preparePublicRelease(root,authorization){
  if(authorization.projectId!==PROJECT||authorization.build!==true)throw new Error('PUBLIC_BUILD_IDENTITY_REQUIRED');
  const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
  if(pkg.name!=='@dlkt/info-core'||pkg.version!=='0.9.46')throw new Error('PUBLIC_BUILD_SOURCE_MISMATCH');
  const dest=join(root,'public-launch');mkdirSync(dest,{recursive:true});
  for(const file of ['personal-contracts.js','personal-session.js','personal-reminders.js','personal-reminders-agenda.js','personal-reminders-browser.js','personal-reminders-copy.js','personal-reminders-form.js','personal-device-session.js','personal-reminders-push.js','personal-reminders-push-copy.js','dlkt-notification-worker.js','personal-reminders-languages.js','personal-profile-fields.js','personal-browser.js','personal-relevance.js','country-editions.js','commercial.js','commercial-browser.js','commercial.css','news-story-browser.js','news-story.css','knowledge.js','knowledge-stream.js','knowledge-exposure.js','knowledge-catalog.js','knowledge-browser.js','knowledge.css','news-day.js','organizations.html','organizations.css','organization-setup.js','organization-browser.js','iceo.html','iceo.css','editorial-cards.css','reading-follow.css','story-grouping.js','worksite-fire-threads.js','follow-stories.js','category-follow.js','follow-browser.js','editorial-subject-semantics.js','i18n-reading-messages.js','i18n-media-messages.js','reader-theme.css','reader-theme.js','entry-reload.js','explore.css','i18n.css','i18n-catalog.js','i18n-locale.js','i18n-browser.js','explore-browser.js','explore-canonical-reading.js','explore-state.js','explore-selection.js','explore-geography.js','explore-event-city-identity.js','editorial-presentation.js','loading.css','header.css','topics.js','editorial-topics.js','editorial-categories.js','news-sources.js','news-subject-context.js','news-taxonomy.js','news-stream.js','news-scroll-settle.js','news-append-boundary.js','news-masonry.js','news-filters.js','card-motion.js','card-motion.css','news-reading-state.js','news-reading-fields.js','news-continuation.js','news-reading-resolution.js','news-unavailable-browser.js','news-unavailable-messages.js','news-edition-context.js','reviewed-event-briefs.js','newsroom-readings.js','reviewed-originals-fr.js','news-edition-order.js','contracts.js','news-page-contracts.js','news-event-geography.js','news-order-evidence.js','editorial-translation-contracts.js','editorial-translation-browser.js','editorial-translation-reader.js','i18n-editorial-translation-messages.js','i18n-news-category-labels.js','google-translate-attribution.png','google-translate-attribution-night.png','translation-notice.html','article-subject.js','evidence-consistency.js','editorial-ranking.js','editorial-relevance.js','live-edition.js','glance-weather-motion.js','glance-messages.js','weather-motion.css','personal-inbox.css','wallet-personal-inbox.js','context-photos.js','editorial-photos.js','source-relevance.js','context.js','contextual.js','contextual-today.js','home-local.js','home-edition.js','loading.js','source-links.js','credits.js','card-guide.js','iceo.js','reader.js','insight-browser.js','insight-contracts.js','device-memory.js','comparison.js','return-brief.js','saved-updates.js','card-photo-catalog.js','card-photo-browser.js','article-photo-reference.js','reviewed-photos.js','card-validation.js','admin.css','audience-browser-entry.js','account.html','account-contracts.js','account-browser.js','account-presentation.js','brand-welcome-copy.js','i18n-country-hint.js','i18n-region-language.js','wallet.html','wallet.css','connections-browser.js','connections-types.js','wallet-events.js','wallet-contracts.js','data-guards.js','wallet-providers.js','wallet-browser.js','wallet-presentation.js','wallet-home-browser.js','edition-browser.js','edition-artifact.js','edition-render.js','local-browser.js','local-news-policy.js','local-startup.js','local-edition-area.js','local-contracts.js','local-memory.js','local-presentation.js','local-reading-paragraph.js','local-card-node.js','local-photo-reference.js','local-event-calendar.js','local-places.js','local-reference-places.js','local-discovery.js','entry-browser.js','entry-state.js', 'entry-header.js','daily-browser.js','daily-contracts.js','daily-selection.js','daily-reading.js','daily-interests.js','glance-browser.js','glance-contracts.js','glance-presentation.js','glance-preferences.js','glance-ticker.js','shared-card-link.js','shared-card-actions.js','shared-card-browser.js','favicon.svg','favicon-kate-fb7b2e60.png','favicon.ico','apple-touch-icon.png','kate-head.png','manifest.webmanifest','about.html','terms.html','privacy.html','cookies.html','disclaimer.html','sources.html','accessibility.html','company.html','contact.html'])copyFileSync(join(root,'public',file),join(dest,file==='iceo.html'?'index.html':file));
  mkdirSync(join(dest,'card-media'),{recursive:true});
  for(const photo of [...REVIEWED_PHOTOS,...CONTEXT_PHOTOS,...EDITORIAL_PHOTOS])copyFileSync(join(root,'public',photo.path.slice(1)),join(dest,photo.path.slice(1)));
  // Compile the browser-only module from pinned TypeScript. No measurement
  // request is made by an unconsented reader; the endpoint is dark by default.
  const audienceBrowser=readFileSync(join(root,'.build/src/audience/browser.js'),'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'');
  writeFileSync(join(dest,'audience-browser.js'),audienceBrowser);
  copyFileSync(join(dest,'index.html'),join(dest,'companion.html'));
  const sourcesFile=join(dest,'sources.html');
  const sourcePage=readFileSync(sourcesFile,'utf8');
  if(sourcePage.split('</main>').length!==2)throw Error('SOURCE_ATLAS_INSERTION_INVALID');
  writeFileSync(sourcesFile,sourcePage.replace('</main>',renderSourceAtlas(worldSourceAtlas())+'</main>'));

  // Public, deterministic provenance. No secrets, database identity or live-health claims.
  const sourceManifest=readFileSync(join(root,`RELEASE-${pkg.version}.json`),'utf8');
  const receipt=createPublicBuildReceipt(sourceManifest,process.env.VERCEL_GIT_COMMIT_SHA);
  writeFileSync(join(dest,'release.json'),JSON.stringify(receipt,null,2)+'\n');

  writeFileSync(join(dest,'robots.txt'),['facebookexternalhit','Facebot','Twitterbot'].map(agent=>`User-agent: ${agent}\nAllow: /card/\nAllow: /api/card-image\nDisallow: /\n`).join('\n')+'\nUser-agent: *\nDisallow: /\n');
  // Check the shipped files after curation, including lazy imports in pages a smoke test may not open.
  for(const filename of readdirSync(dest).filter(name=>name.endsWith('.js'))){
    const source=readFileSync(join(dest,filename),'utf8');
    for(const {fileName:specifier} of ts.preProcessFile(source,true,true).importedFiles){
      if(!specifier.startsWith('./')&&!specifier.startsWith('../')&&!/^\/(?!\/)/u.test(specifier))continue;
      const path=new URL(specifier,'https://www.dlkt.info/'+filename).pathname;
      if(!existsSync(join(dest,path)))throw Error('PUBLIC_MODULE_MISSING: '+filename+' -> '+specifier);
    }
  }
  for(const file of readdirSync(join(root,'api'))){if(!['iceo.ts','iceo-refresh.ts','news-page.ts','news-translate.ts','admin.ts','audience.ts','insight.ts','edition.ts','account.ts','account-session.ts','local.ts','places.ts','card.ts','glance.ts','card-image.ts','article-photo.ts','wallet.ts','connections.ts','share-archive.ts'].includes(file))rmSync(join(root,'api',file),{recursive:true,force:true});}
  copyFileSync(join(root,'vercel.public.json'),join(root,'vercel.json'));
  return {version:pkg.version,api:['/api/iceo','/api/iceo-refresh','/api/news-page','/api/news-translate','/api/admin','/api/audience','/api/insight','/api/edition','/api/account','/api/account-session','/api/local','/api/places','/api/card','/api/glance','/api/card-image','/api/article-photo','/api/wallet','/api/connections','/api/share-archive'],automaticJobs:1,publicFiles:readdirSync(dest).sort()};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(process.env.VERCEL!=='1'||process.env.VERCEL_PROJECT_ID!==PROJECT)throw new Error('PUBLIC_BUILD_CONTEXT_REQUIRED');
  console.log('ICEO_PUBLIC_SURFACE '+JSON.stringify(preparePublicRelease(process.cwd(),{projectId:process.env.VERCEL_PROJECT_ID,build:true})));
}
