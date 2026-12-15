import {readFileSync} from 'node:fs';
import {prepareReadingLanguage} from '../../source/.build/src/iceo/reading-language-preparation.js';
const {readings}=JSON.parse(readFileSync(new URL('./story.json',import.meta.url),'utf8'));
const report=[];
for(const reading of readings){
 const attempts=[];
 for(const pair of [reading,...(reading.alternatives??[])]){
  const fields=await prepareReadingLanguage(pair.title,pair.summary,reading.locale);
  attempts.push(fields);
  if(fields.length===2)break;
 }
 report.push({locale:reading.locale,attempts,complete:attempts.some(fields=>fields.length===2)});
}
console.log(JSON.stringify({scope:'Offline wording only; not source binding or coverage',total:report.length,complete:report.filter(row=>row.complete).map(row=>row.locale),unconfirmed:report.filter(row=>!row.complete)}));
