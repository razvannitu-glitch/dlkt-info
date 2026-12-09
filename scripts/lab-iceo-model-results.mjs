import {readFileSync} from 'node:fs';
import {confirmsFieldLanguage} from '../source/src/iceo/field-language.ts';
const LOCALES=Object.keys(JSON.parse(readFileSync(new URL('./iceo-local-model.json',import.meta.url),'utf8')).targets).map(code=>({code}));
// The input is synthetic and the workflow has no credentials, publisher text or publication step.
const report=JSON.parse(readFileSync(process.argv[2],'utf8'));
const rows=report.results;
const codes=LOCALES.map(({code})=>code);
if(!Array.isArray(rows)||rows.length!==codes.length||new Set(rows.map(row=>row.locale)).size!==codes.length||
 rows.some(row=>!codes.includes(row.locale)))throw Error('MODEL_BENCHMARK_MEMBERSHIP');
const assessed=rows.map(({locale,title,summary})=>({
 locale,title,summary,
 titleConfirmed:confirmsFieldLanguage(title,locale),
 summaryConfirmed:confirmsFieldLanguage(summary,locale),
 distinct:typeof title==='string'&&typeof summary==='string'&&title.trim()!==summary.trim()
}));
const complete=assessed.filter(row=>row.titleConfirmed&&row.summaryConfirmed&&row.distinct).length;
console.log('ICEO_MODEL_LANGUAGE_BENCHMARK',JSON.stringify({revision:report.revision,manifestSha256:report.manifestSha256,
 seconds:report.seconds,peakChildRSSKiB:report.peakChildRSSKiB,pairs:rows.length,complete,results:assessed}));
if(complete!==codes.length)process.exitCode=1;
