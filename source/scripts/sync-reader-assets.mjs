import {readFileSync,writeFileSync} from 'node:fs';
// A synchronous classic script applies an explicit appearance choice before reader CSS paints.
// NodeNext emits only an empty module marker for this self-contained controller.
const theme=readFileSync('.build/src/theme/browser.js','utf8')
 .replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replace(/^export \{\};\r?\n?/gmu,'');
if(/^\s*(?:import|export)\b/mu.test(theme))throw Error('READER_THEME_CLASSIC_SCRIPT_REQUIRED');
writeFileSync('public/reader-theme.js',theme);
// The homepage reload guard is a separate early classic entry controller.
const entryReload=readFileSync('.build/src/entry/reload.js','utf8')
 .replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replace(/^export \{\};\r?\n?/gmu,'');
if(/^\s*(?:import|export)\b/mu.test(entryReload))throw Error('ENTRY_RELOAD_CLASSIC_SCRIPT_REQUIRED');
writeFileSync('public/entry-reload.js',entryReload);
/** Ship the exact compiled strict-TypeScript controller without source map disclosure. */
for(const [name,target] of [['personal-relevance','personal-relevance'],['country-editions','country-editions'],['commercial','commercial'],['commercial-browser','commercial-browser'],['news-reading-fields','news-reading-fields'],['news-story-browser','news-story-browser'],['reviewed-event-briefs','reviewed-event-briefs'],['newsroom-readings','newsroom-readings'],['knowledge','knowledge'],['knowledge-stream','knowledge-stream'],['knowledge-exposure','knowledge-exposure'],['knowledge-catalog','knowledge-catalog'],['knowledge-browser','knowledge-browser'],['news-day','news-day'],['news-edition-order','news-edition-order'],['contracts','contracts'],['news-page-contracts','news-page-contracts'],['news-event-geography','news-event-geography'],['news-order-evidence','news-order-evidence'],['editorial-translation-contracts','editorial-translation-contracts'],['editorial-translation-browser','editorial-translation-browser'],['editorial-translation-reader','editorial-translation-reader'],['news-continuation','news-continuation'],['news-reading-resolution','news-reading-resolution'],['news-unavailable-browser','news-unavailable-browser'],['news-unavailable-messages','news-unavailable-messages'],['news-edition-context','news-edition-context'],['article-subject','article-subject'],['evidence-consistency','evidence-consistency'],['editorial-presentation','editorial-presentation'],['story-grouping','story-grouping'],['worksite-fire-threads','worksite-fire-threads'],['follow-stories','follow-stories'],['category-follow','category-follow'],['follow-browser','follow-browser'],['editorial-subject-semantics','editorial-subject-semantics'],['live-edition','live-edition'],['editorial-relevance','editorial-relevance'],['news-sources','news-sources'],['news-subject-context','news-subject-context'],['news-taxonomy','news-taxonomy'],['news-stream','news-stream'],['news-scroll-settle','news-scroll-settle'],['news-append-boundary','news-append-boundary'],['news-masonry','news-masonry'],['news-filters','news-filters'],['card-motion','card-motion'],['news-reading-state','news-reading-state'],['editorial-categories','editorial-categories'],['editorial-ranking','editorial-ranking'],['source-relevance','source-relevance'],['editorial-topics','editorial-topics'],['context','context'],['contextual','contextual'],['contextual-today','contextual-today'],['home-local','home-local'],['home-edition','home-edition'],['loading','loading'],['card-guide','card-guide'],['source-links','source-links'],['credits','credits'],['topics','topics'],['browser','iceo'],['reader','reader'],['insight-browser','insight-browser'],['insight-contracts','insight-contracts'],['device-memory','device-memory'],['comparison','comparison'],['return-brief','return-brief'],['saved-updates','saved-updates'],['card-validation','card-validation']]){
 const compiled=readFileSync(`.build/src/iceo/${name}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'');
 writeFileSync(`public/${target}.js`,compiled);
}

const eventGeography=readFileSync('public/news-event-geography.js','utf8')
 .replaceAll("'../explore/geography.js'","'./explore-geography.js'")
 .replaceAll("'../explore/event-city-identity.js'","'./explore-event-city-identity.js'")
 .replaceAll("'../local/news-policy.js'","'./local-news-policy.js'");
writeFileSync('public/news-event-geography.js',eventGeography);

for(const [source,target] of [['account/contracts','account-contracts'],['account/browser','account-browser'],['edition/browser','edition-browser'],['edition/artifact-contracts','edition-artifact'],['edition/render','edition-render']]){
 let compiled=readFileSync(`.build/src/${source}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'');
 compiled=compiled.replaceAll('../iceo/','./').replaceAll("'./artifact-contracts.js'","'./edition-artifact.js'").replaceAll("'./render.js'","'./edition-render.js'");
 if(source==='account/browser')compiled=compiled.replaceAll("'./contracts.js'","'./account-contracts.js'").replaceAll("'../daily/contracts.js'","'./daily-contracts.js'").replaceAll("'../wallet/contracts.js'","'./wallet-contracts.js'");
 writeFileSync(`public/${target}.js`,compiled);
}
const main=readFileSync('public/iceo.js','utf8').replaceAll("'../local/startup.js'","'./local-startup.js'").replaceAll("'../edition/browser.js'","'./edition-browser.js'").replaceAll("'../local/contracts.js'","'./local-contracts.js'").replaceAll("'../local/card-node.js'","'./local-card-node.js'").replaceAll("'../local/presentation.js'","'./local-presentation.js'").replaceAll("'../explore/browser.js'","'./explore-browser.js'");writeFileSync('public/iceo.js',main);
for(const name of ['state','selection','geography','event-city-identity','browser','canonical-reading']){
 const compiled=readFileSync(`.build/src/explore/${name}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'')
  .replaceAll("'../i18n/locale.js'","'./i18n-locale.js'")
  .replaceAll('../iceo/','./').replaceAll("'../local/contracts.js'","'./local-contracts.js'")
  .replaceAll("'./state.js'","'./explore-state.js'").replaceAll("'./selection.js'","'./explore-selection.js'").replaceAll("'./geography.js'","'./explore-geography.js'").replaceAll("'./event-city-identity.js'","'./explore-event-city-identity.js'").replaceAll("'./canonical-reading.js'","'./explore-canonical-reading.js'");
 writeFileSync(`public/explore-${name}.js`,compiled);
}
for(const name of ['home-local','personal-relevance','news-reading-state','news-page-contracts','news-continuation','news-unavailable-browser','news-unavailable-messages','news-edition-context','reviewed-event-briefs']){
 const localImports=readFileSync(`public/${name}.js`,'utf8').replaceAll("'../i18n/locale.js'","'./i18n-locale.js'").replaceAll("'../local/contracts.js'","'./local-contracts.js'").replaceAll("'../local/news-policy.js'","'./local-news-policy.js'").replaceAll("'../local/photo-reference.js'","'./local-photo-reference.js'");writeFileSync(`public/${name}.js`,localImports);
}

for(const name of ['browser','contracts','memory','presentation','reading-paragraph','card-node','photo-reference','event-calendar','places','discovery','reference-places','news-policy','startup','edition-area']){
 const compiled=readFileSync(`.build/src/local/${name}.js`,'utf8').replaceAll("'../iceo/news-reading-fields.js'","'./news-reading-fields.js'").replaceAll("'../i18n/country-hint.js'","'./i18n-country-hint.js'").replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll("'./contracts.js'","'./local-contracts.js'").replaceAll("'./news-policy.js'","'./local-news-policy.js'").replaceAll("'./startup.js'","'./local-startup.js'").replaceAll("'./memory.js'","'./local-memory.js'").replaceAll("'./presentation.js'","'./local-presentation.js'").replaceAll("'./places.js'","'./local-places.js'").replaceAll("'./reference-places.js'","'./local-reference-places.js'").replaceAll("'./discovery.js'","'./local-discovery.js'").replaceAll("'./card-node.js'","'./local-card-node.js'").replaceAll("'../i18n/locale.js'","'./i18n-locale.js'").replaceAll("'./reading-paragraph.js'","'./local-reading-paragraph.js'").replaceAll("'./photo-reference.js'","'./local-photo-reference.js'").replaceAll("'./event-calendar.js'","'./local-event-calendar.js'").replaceAll('../iceo/','./').replaceAll("'../glance/weather-motion.js'","'./glance-weather-motion.js'").replaceAll("'../i18n/browser.js'","'./i18n-browser.js'").replaceAll("'../media/browser.js'","'./card-photo-browser.js'");
 writeFileSync(`public/local-${name}.js`,compiled);
}

for(const name of ['browser','state','header']){
 const compiled=readFileSync(`.build/src/entry/${name}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll("'../local/contracts.js'","'./local-contracts.js'").replaceAll("'../local/presentation.js'","'./local-presentation.js'").replaceAll("'./state.js'","'./entry-state.js'").replaceAll("'./header.js'","'./entry-header.js'").replaceAll("'../i18n/browser.js'","'./i18n-browser.js'");
 writeFileSync(`public/entry-${name}.js`,compiled);
}

for(const name of ['contracts','selection','reading','interests','browser']){
 let compiled=readFileSync(`.build/src/daily/${name}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'');
 compiled=compiled.replaceAll('../iceo/','./').replaceAll("'../local/contracts.js'","'./local-contracts.js'").replaceAll("'../local/card-node.js'","'./local-card-node.js'").replaceAll("'../local/presentation.js'","'./local-presentation.js'").replaceAll("'../local/memory.js'","'./local-memory.js'").replaceAll("'../local/news-policy.js'","'./local-news-policy.js'").replaceAll("'../local/photo-reference.js'","'./local-photo-reference.js'").replaceAll("'./contracts.js'","'./daily-contracts.js'").replaceAll("'./selection.js'","'./daily-selection.js'").replaceAll("'./reading.js'","'./daily-reading.js'").replaceAll("'./interests.js'","'./daily-interests.js'");
 writeFileSync(`public/daily-${name}.js`,compiled);
}
for(const name of ['device-memory','saved-updates']){
 const compiled=readFileSync(`public/${name}.js`,'utf8').replaceAll("'../daily/contracts.js'","'./daily-contracts.js'");writeFileSync(`public/${name}.js`,compiled);
}

for(const [source,target] of [['link','shared-card-link'],['actions','shared-card-actions'],['page-browser','shared-card-browser']]){
 const compiled=readFileSync(`.build/src/share/${source}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll('../iceo/','./').replaceAll("'./link.js'","'./shared-card-link.js'");
 writeFileSync(`public/${target}.js`,compiled);
}
for(const name of ['iceo','daily-browser','entry-browser','follow-browser']){
 const js=readFileSync(`public/${name}.js`,'utf8').replaceAll("'../share/actions.js'","'./shared-card-actions.js'").replaceAll("'../share/link.js'","'./shared-card-link.js'");
 writeFileSync(`public/${name}.js`,js);
}

for(const name of ['contracts','presentation','preferences','ticker','weather-motion','messages','browser']){
 let compiled=readFileSync(`.build/src/glance/${name}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'');
 compiled=compiled.replaceAll("'./messages.js'","'./glance-messages.js'").replaceAll("'../local/startup.js'","'./local-startup.js'").replaceAll("'./contracts.js'","'./glance-contracts.js'").replaceAll("'./presentation.js'","'./glance-presentation.js'").replaceAll("'./preferences.js'","'./glance-preferences.js'").replaceAll("'./ticker.js'","'./glance-ticker.js'").replaceAll("'./weather-motion.js'","'./glance-weather-motion.js'").replaceAll("'../local/contracts.js'","'./local-contracts.js'").replaceAll("'../local/presentation.js'","'./local-presentation.js'").replaceAll("'../local/reading-paragraph.js'","'./local-reading-paragraph.js'").replaceAll("'../i18n/browser.js'","'./i18n-browser.js'").replaceAll('../iceo/','./');
 writeFileSync(`public/glance-${name}.js`,compiled);
}

for(const name of ['setup','browser']){
 const compiled=readFileSync(`.build/src/organizations/${name}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll("'./setup.js'","'./organization-setup.js'").replaceAll('../iceo/','./');
 writeFileSync(`public/organization-${name}.js`,compiled);
}
for(const name of ['entry-browser','iceo']){
 const compiled=readFileSync(`public/${name}.js`,'utf8').replaceAll("'../organizations/setup.js'","'./organization-setup.js'");
 writeFileSync(`public/${name}.js`,compiled);
}
for (const name of ['local-edition-area','local-browser','entry-browser','iceo','news-event-geography','news-continuation','news-page-contracts','news-edition-context']) {
 const file='public/'+name+'.js';
 const js=readFileSync(file,'utf8').replaceAll("'../explore/geography.js'","'./explore-geography.js'").replaceAll("'../local/edition-area.js'", "'./local-edition-area.js'").replaceAll("'./edition-area.js'","'./local-edition-area.js'");
 writeFileSync(file,js);
}
await import('./generate-legal-pages.mjs');

for(const [name,target]of [['catalog','card-photo-catalog'],['reviewed-photos','reviewed-photos'],['context-photos','context-photos'],['editorial-photos','editorial-photos'],['article-photo-reference','article-photo-reference'],['browser','card-photo-browser']]){
 const js=readFileSync(`.build/src/media/${name}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll('../iceo/','./').replaceAll("'../local/news-policy.js'","'./local-news-policy.js'").replaceAll("'../local/photo-reference.js'","'./local-photo-reference.js'").replaceAll("'./catalog.js'","'./card-photo-catalog.js'").replaceAll("'../i18n/browser.js'","'./i18n-browser.js'");
 writeFileSync(`public/${target}.js`,js);
}
for(const name of ['iceo','daily-browser','shared-card-browser','edition-browser']){
 const js=readFileSync(`public/${name}.js`,'utf8').replaceAll("'../media/browser.js'","'./card-photo-browser.js'");writeFileSync(`public/${name}.js`,js);
}

// Only browser-safe Wallet contracts and controllers enter the public bundle.
for(const [source,target] of [['contracts','wallet-contracts'],['providers','wallet-providers'],['events','wallet-events'],['browser','wallet-browser'],['home-browser','wallet-home-browser'],['personal-inbox','wallet-personal-inbox']]){
 const compiled=readFileSync(`.build/src/wallet/${source}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll("'./contracts.js'","'./wallet-contracts.js'").replaceAll("'./providers.js'","'./wallet-providers.js'").replaceAll("'../daily/contracts.js'","'./daily-contracts.js'").replaceAll("'../iceo/topics.js'","'./topics.js'").replaceAll("'../data/guards.js'","'./data-guards.js'").replaceAll("'../connections/browser.js'","'./connections-browser.js'").replaceAll("'./personal-inbox.js'","'./wallet-personal-inbox.js'").replaceAll("'./events.js'","'./wallet-events.js'");
 writeFileSync(`public/${target}.js`,compiled);
}

for(const [source,target] of [['browser','connections-browser'],['types','connections-types']]){
 const compiled=readFileSync(`.build/src/connections/${source}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll("'./types.js'","'./connections-types.js'").replaceAll("'../wallet/providers.js'","'./wallet-providers.js'").replaceAll("'../wallet/events.js'","'./wallet-events.js'").replaceAll("'../data/guards.js'","'./data-guards.js'");
 writeFileSync(`public/${target}.js`,compiled);
}

writeFileSync('public/data-guards.js',readFileSync('.build/src/data/guards.js','utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,''));

for(const name of ['catalog','locale','browser','reading-messages','media-messages','editorial-translation-messages','news-category-labels','country-hint','region-language']){
 const compiled=readFileSync(`.build/src/i18n/${name}.js`,'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll('../iceo/','./').replaceAll("'./region-language.js'","'./i18n-region-language.js'").replaceAll("'./reading-messages.js'","'./i18n-reading-messages.js'").replaceAll("'./media-messages.js'","'./i18n-media-messages.js'").replaceAll("'./catalog.js'","'./i18n-catalog.js'").replaceAll("'./locale.js'","'./i18n-locale.js'");
 writeFileSync(`public/i18n-${name}.js`,compiled);
}
for(const name of ['iceo','explore-browser','follow-browser','daily-browser','glance-browser','newsroom-readings','news-page-contracts','knowledge','knowledge-browser','country-editions','news-taxonomy','news-reading-fields','news-story-browser','editorial-translation-contracts','editorial-translation-browser','editorial-translation-reader']){
 const js=readFileSync(`public/${name}.js`,'utf8').replaceAll("'../i18n/browser.js'","'./i18n-browser.js'").replaceAll("'../i18n/locale.js'","'./i18n-locale.js'").replaceAll("'../i18n/editorial-translation-messages.js'","'./i18n-editorial-translation-messages.js'").replaceAll("'../i18n/news-category-labels.js'","'./i18n-news-category-labels.js'").replaceAll("'../local/news-policy.js'","'./local-news-policy.js'");writeFileSync(`public/${name}.js`,js);
}

// Browser-safe personal preferences, identity receipt and ephemeral reader only.
for(const name of ['contracts','session','device-session','profile-fields','browser','reminders','reminders-browser','reminders-agenda','reminders-form','reminders-copy','reminders-languages','reminders-push','reminders-push-copy']){
 const compiled=readFileSync('.build/src/personal/'+name+'.js','utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'')
  .replaceAll("'./reminders.js'","'./personal-reminders.js'")
  .replaceAll("'./device-session.js'","'./personal-device-session.js'")
  .replaceAll("'./reminders-push.js'","'./personal-reminders-push.js'")
  .replaceAll("'./reminders-push-copy.js'","'./personal-reminders-push-copy.js'")
  .replaceAll("'./reminders-agenda.js'","'./personal-reminders-agenda.js'")
  .replaceAll("'./reminders-copy.js'","'./personal-reminders-copy.js'")
  .replaceAll("'./reminders-form.js'","'./personal-reminders-form.js'")
  .replaceAll("'./reminders-languages.js'","'./personal-reminders-languages.js'")
  .replaceAll("'../i18n/browser.js'","'./i18n-browser.js'")
  .replaceAll("'./contracts.js'","'./personal-contracts.js'")
  .replaceAll("'./session.js'","'./personal-session.js'")
  .replaceAll("'../data/guards.js'","'./data-guards.js'")
  .replaceAll("'../wallet/contracts.js'","'./wallet-contracts.js'")
  .replaceAll("'../daily/contracts.js'","'./daily-contracts.js'")
  .replaceAll("'../daily/selection.js'","'./daily-selection.js'")
  .replaceAll("'../daily/reading.js'","'./daily-reading.js'")
  .replaceAll("'../local/contracts.js'","'./local-contracts.js'")
  .replaceAll("'../local/card-node.js'","'./local-card-node.js'")
  .replaceAll('../iceo/','./');
 writeFileSync('public/personal-'+name+'.js',compiled);
}
const notificationWorker=readFileSync('.build/src/personal/notification-worker.js','utf8')
  .replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'')
  .replaceAll("'./reminders-push-copy.js'","'./personal-reminders-push-copy.js'");
writeFileSync('public/dlkt-notification-worker.js',notificationWorker);
for(const name of ['wallet-contracts','wallet-browser','account-browser','personal-relevance']){
 const compiled=readFileSync('public/'+name+'.js','utf8')
  .replaceAll("'../personal/contracts.js'","'./personal-contracts.js'")
  .replaceAll("'../personal/session.js'","'./personal-session.js'")
  .replaceAll("'../personal/device-session.js'","'./personal-device-session.js'")
  .replaceAll("'../personal/reminders-push.js'","'./personal-reminders-push.js'")
  .replaceAll("'../personal/reminders-browser.js'","'./personal-reminders-browser.js'")
  .replaceAll("'../personal/profile-fields.js'","'./personal-profile-fields.js'")
  .replaceAll("'../personal/browser.js'","'./personal-browser.js'");
 writeFileSync('public/'+name+'.js',compiled);
}

for(const [source,target] of [['account/presentation','account-presentation'],['brand/welcome-copy','brand-welcome-copy']]){
 const compiled=readFileSync('.build/src/'+source+'.js','utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'')
  .replaceAll("'../i18n/browser.js'","'./i18n-browser.js'")
  .replaceAll("'../i18n/locale.js'","'./i18n-locale.js'")
  .replaceAll("'../brand/welcome-copy.js'","'./brand-welcome-copy.js'");
 writeFileSync('public/'+target+'.js',compiled);
}
{
 const compiled=readFileSync('public/account-browser.js','utf8')
  .replaceAll("'../i18n/browser.js'","'./i18n-browser.js'")
  .replaceAll("'../i18n/locale.js'","'./i18n-locale.js'")
  .replaceAll("'../i18n/country-hint.js'","'./i18n-country-hint.js'")
  .replaceAll("'./presentation.js'","'./account-presentation.js'");
 writeFileSync('public/account-browser.js',compiled);
}

// Wallet utility presentation reuses the same reader preference and country hint as Account.
{
 const compiled=readFileSync('.build/src/wallet/presentation.js','utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'')
  .replaceAll("'../i18n/browser.js'","'./i18n-browser.js'")
  .replaceAll("'../account/presentation.js'","'./account-presentation.js'");
 writeFileSync('public/wallet-presentation.js',compiled);
}
for(const name of ['wallet-browser','personal-browser','connections-browser']){
 const compiled=readFileSync('public/'+name+'.js','utf8')
  .replaceAll("'../i18n/browser.js'","'./i18n-browser.js'")
  .replaceAll("'../i18n/country-hint.js'","'./i18n-country-hint.js'")
  .replaceAll("'./presentation.js'","'./wallet-presentation.js'")
  .replaceAll("'../wallet/presentation.js'","'./wallet-presentation.js'");
 writeFileSync('public/'+name+'.js',compiled);
}

// Serve the reviewed JSON batch as an ordinary ES module, including on mobile browsers.
const readings=JSON.parse(readFileSync('src/iceo/reviewed-originals.fr.json','utf8'));
writeFileSync('public/reviewed-originals-fr.js','export default '+JSON.stringify(readings)+';\n');
