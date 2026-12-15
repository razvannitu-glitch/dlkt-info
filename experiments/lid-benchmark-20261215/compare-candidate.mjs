import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {LOCALES} from '../../source/.build/src/i18n/locale.js';
import {confirmsExpandedFieldLanguage} from '../../source/.build/src/iceo/field-language-expanded.js';
import {join} from 'node:path';
const [directory,mode]=process.argv.slice(2);
const samples=JSON.parse(readFileSync(join(directory,'glot_samples.json'),'utf8'));
const targets=['id','ms','sw'];
const other=LOCALES.map(({code})=>code).filter(code=>!targets.includes(code));
const out={};
const start=performance.now();
// Run application entry FIRST, as on a cold public request (legacy first).
const sw=samples.find(row=>row.key==='pilot:sw:0:title');
const cold=await confirmsExpandedFieldLanguage(sw.text,'sw');
console.log('CANDIDATE_COLD',JSON.stringify({mode,result:cold,ms:performance.now()-start}));
for(const row of samples){
 const result={};
 for(const locale of (row.origin==='pilot'||row.cohort==='stress'?[...targets,...other]:targets))
  result[locale]=await confirmsExpandedFieldLanguage(row.text,locale);
 out[row.key]=result;
}
writeFileSync(join(directory,mode+'.json'),JSON.stringify(out));
console.log('CANDIDATE_RUN',JSON.stringify({mode,fields:samples.length,ms:performance.now()-start,peakRssKiB:process.resourceUsage().maxRSS}));
if(mode==='candidate'){
 const baseline=JSON.parse(readFileSync(join(directory,'baseline.json'),'utf8'));
 const groups={nearby:samples.filter(row=>row.origin==='flores'&&!row.expected.startsWith('other:')),
  broad:samples.filter(row=>row.expected.startsWith('other:')),
  controls:samples.filter(row=>row.cohort==='control'),
  stress:samples.filter(row=>row.cohort==='stress')};
 const results={};
 for(const [name,rows] of Object.entries(groups)){
  results[name]={};
  for(const locale of targets){
   const positive=rows.filter(row=>row.expected===locale),negative=rows.filter(row=>row.expected!==locale);
   results[name][locale]={positive:positive.length,negative:negative.length,
    before:positive.filter(row=>baseline[row.key][locale]).length,after:positive.filter(row=>out[row.key][locale]).length,
    lost:positive.filter(row=>baseline[row.key][locale]&&!out[row.key][locale]).length,
    wrongBefore:negative.filter(row=>baseline[row.key][locale]).length,wrongAfter:negative.filter(row=>out[row.key][locale]).length};
  }
 }
 const pilot={};
 for(const locale of LOCALES.map(({code})=>code)){
  const rows=samples.filter(row=>row.origin==='pilot'&&row.expected===locale);
  const pairCount=rows.length/2;const evaluate=map=>Array.from({length:pairCount},(_,i)=>i).filter(i=>rows.filter(row=>row.key.startsWith('pilot:'+locale+':'+i+':')).every(row=>map[row.key][locale]));
  pilot[locale]={before:evaluate(baseline),after:evaluate(out)};
 }
 const unrelatedChanges=samples.filter(row=>row.origin==='pilot'||row.cohort==='stress').flatMap(row=>other.filter(locale=>baseline[row.key][locale]!==out[row.key][locale]).map(locale=>({key:row.key,locale})));
 const report={results,pilot,unrelatedChanges};
 writeFileSync(join(directory,'candidate-report.json'),JSON.stringify(report));
 console.log('CANDIDATE_REPORT',JSON.stringify(report));
 // Strict, predetermined safety and improvement boundary; no changing
 // thresholds after observing these test results.
 if(unrelatedChanges.length||results.nearby.sw.after<950||results.nearby.sw.lost!==0||
 !pilot.sw.after.length||targets.some(locale=>Object.values(results).some(group=>group[locale].wrongAfter!==0))||
 ['id','ms'].some(locale=>results.nearby[locale].after<results.nearby[locale].before))
  throw Error('CANDIDATE_SAFETY_OR_COVERAGE_GATE');
}
