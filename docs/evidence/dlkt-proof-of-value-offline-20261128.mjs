// Research harness; no network, accounts or persistence. Only exact checked-in public JS blobs.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sources = [
  {
    "path": "source/public/comparison.js",
    "blobSha": "f361221f41cfd65d83490b3cc4595a3baff7b91d"
  },
  {
    "path": "source/public/reader.js",
    "blobSha": "e6f2fa789e0435c11e919a4a840912031b8317d8"
  },
  {
    "path": "source/public/daily-selection.js",
    "blobSha": "4bf1b8737edcff3d888b76af3941ad96d801b527"
  },
  {
    "path": "source/public/daily-contracts.js",
    "blobSha": "fe40a2b3f905bd6d98c76822b06cffd46fd3829b"
  }
];
const root = new URL('../../', import.meta.url);
for (const {path,blobSha} of sources) {
  const b = await readFile(new URL(path, root));
  const sha = createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
  if (sha !== blobSha) throw new Error('BENCHMARK_SOURCE_MISMATCH: '+path);
}
const {metadataChanges} = await import(new URL('source/public/comparison.js',root));
const {classifyNotice} = await import(new URL('source/public/reader.js',root));
const {topicSignature,isHidden} = await import(new URL('source/public/daily-selection.js',root));
function runCases({metadataChanges,classifyNotice,topicSignature,isHidden}){
  const now=Date.parse("2026-11-28T12:00:00.000Z"),zone="Europe/Bucharest";
  const card={id:"synthetic-a",identity:"https://benchmark.invalid/a",sourceUrl:"https://benchmark.invalid/a",title:"Synthetic project tool",kind:"software-release",date:"2026-11-27T09:00:00.000Z",dateLabel:"Published",deadline:null,version:"v1",publisher:"Synthetic publisher",observedAt:"2026-11-28T10:00:00.000Z",contentHash:"a".repeat(64),sourceState:"verified",summary:"Initial synthetic scope."};
  const notice={...card,kind:"procurement-notice",title:"Contract notice for fictional project",deadline:"2026-12-01",version:null};
  const article={...card,kind:"publication",title:"Fictional program update",version:null};
  const corrected={...article,summary:"Corrected eligibility: restricted to a different cohort."};
  const item=(c,signature=topicSignature(c),change="same")=>({id:"topic:"+c.id,signature,change,topic:{card:c,related:[]}});
  const thread=JSON.stringify(["dlkt-daily-story-feedback-1","synthetic-stable-thread"]);
  const fb=(i,action="not-today",day="2026-11-28",timezone=zone)=>({id:i.id,signature:i.signature,action,day,timezone});
  const fields=(a,b)=>metadataChanges(a,b).map(x=>x.field);
  const cases=[
    ["D01","metadata","Unchanged observation",[],()=>fields(card,card)],
    ["D02","metadata","Refresh timestamp/hash alone",[],()=>fields(card,{...card,observedAt:"2026-11-28T11:00:00.000Z",contentHash:"b".repeat(64)})],
    ["D03","metadata","Version update",["version"],()=>fields(card,{...card,version:"v2"})],
    ["D04","metadata","Deadline changes",["deadline"],()=>fields(notice,{...notice,deadline:"2026-12-05"})],
    ["D05","metadata","Eligibility correction in summary",["summary"],()=>fields(article,corrected)],
    ["D06","metadata","Correction retains before/after",[{field:"summary",before:article.summary,after:corrected.summary}],()=>metadataChanges(article,corrected)],
    ["D07","metadata","Missing prior summary is distinct from known",[{field:"summary",before:null,after:article.summary}],()=>metadataChanges({...article,summary:undefined},article)],
    ["O01","notice","Future listed deadline, status not inferred","deadline-ahead",()=>classifyNotice(notice,now)],
    ["O02","notice","Deadline today","deadline-today",()=>classifyNotice({...notice,deadline:"2026-11-28"},now)],
    ["O03","notice","Expired opportunity","expired",()=>classifyNotice({...notice,deadline:"2026-11-27"},now)],
    ["O04","notice","Award with misleading future deadline","awarded",()=>classifyNotice({...notice,title:"Contract award notice for fictional project"},now)],
    ["O05","notice","Cancelled with misleading future deadline","cancelled",()=>classifyNotice({...notice,title:"Contract notice: cancellation of fictional project"},now)],
    ["O06","notice","Unknown deadline","unconfirmed",()=>classifyNotice({...notice,deadline:null},now)],
    ["O07","notice","Impossible date","unconfirmed",()=>classifyNotice({...notice,deadline:"2026-11-31"},now)],
    ["O08","notice","Stale source with future date","unconfirmed",()=>classifyNotice({...notice,sourceState:"stale"},now)],
    ["O09","notice","Ordinary release not a procurement notice","not-applicable",()=>classifyNotice(card,now)],
    ["F01","feedback","Same item suppressed today",true,()=>isHidden(item(article),[fb(item(article))],now,zone)],
    ["F02","feedback","Refresh alone stays suppressed",true,()=>isHidden(item({...article,contentHash:"c".repeat(64)}),[fb(item(article))],now,zone)],
    ["F03","feedback","Ungrouped material correction reappears",false,()=>isHidden(item(corrected,topicSignature(corrected),"different"),[fb(item(article))],now,zone)],
    ["F04","feedback","Same thread new representative remains suppressed",true,()=>isHidden(item({...article,id:"synthetic-b"},thread,"coverage"),[fb(item(article,thread))],now,zone)],
    ["F05","feedback","Same thread material eligibility correction should reappear",false,()=>isHidden(item(corrected,thread,"different"),[fb(item(article,thread))],now,zone)],
    ["F06","feedback","Different thread not suppressed",false,()=>isHidden(item(corrected,JSON.stringify(["dlkt-daily-story-feedback-1","another-thread"]),"different"),[fb(item(article,thread))],now,zone)],
    ["F07","feedback","Next local day not suppressed",false,()=>isHidden(item(article),[fb(item(article))],now+86400000,zone)],
    ["F08","feedback","Useful does not suppress",false,()=>isHidden(item(article),[fb(item(article),"useful")],now,zone)]
  ];
  return cases.map(([id,area,description,expected,execute])=>{
    let observed;try{observed=execute()}catch(error){observed={error:String(error)}}
    return {id,area,description,expected,observed,pass:JSON.stringify(expected)===JSON.stringify(observed)};
  });
}
const cases = runCases({metadataChanges,classifyNotice,topicSignature,isHidden});
console.log(JSON.stringify({sourceCommit:"ab84af3578888b43dccbd8598883f6feeb75b570",cases,passed:cases.filter(x=>x.pass).length,total:cases.length},null,2));
if (cases.some(c=>!c.pass)) process.exitCode = 1;
