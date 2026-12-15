import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { confirmsExpandedFieldLanguage } from '../../source/.build/src/iceo/field-language-expanded.js';
const [directory]=process.argv.slice(2);
const samples=JSON.parse(readFileSync(join(directory,'samples.json'),'utf8'));
const targets=['id','ms','sw'];
const result={};
const started=performance.now();
for(const row of samples){
 const flags={};
 for(const target of targets) flags[target]=await confirmsExpandedFieldLanguage(row.text,target);
 result[row.key]=flags;
}
if(!Object.values(result).some(row=>Object.values(row).some(Boolean))) throw new Error('Production field verifier returned no positive evidence; experiment is invalid');
writeFileSync(join(directory,'baseline.json'),JSON.stringify(result));
console.log('BASELINE_RESOURCE',JSON.stringify({seconds:(performance.now()-started)/1000,peakRssKiB:process.resourceUsage().maxRSS,fields:samples.length,requests:samples.length*targets.length}));
