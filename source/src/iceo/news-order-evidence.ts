/** DLKT NF ordering evidence from one checked original, never a measured impact score. */
export interface NewsOrderEvidence {
 readonly version:'dlkt-nf-1';
 readonly development:0|1|2|3;
 readonly essential:boolean;
 readonly localReference:boolean;
 // Empty interest context yields country 0/2/4, plus the existing corroborated-city weight 8.
 readonly relevance:0|2|4|10|12;
 readonly discovered:boolean;
 readonly headline:0|1|2;
 readonly frontpage:boolean;
 readonly publishedAt:string;
 /** Unique original card.id, never a publisher/feed ID or an entry in sourceIds. */
 readonly sourceId:string;
}
const fields=['version','development','essential','localReference','relevance','discovered','headline','frontpage','publishedAt','sourceId'] as const;
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const stamp=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
export function validNewsOrderEvidence(value:unknown):value is NewsOrderEvidence {
 if(!object(value)||Object.keys(value).length!==fields.length||!fields.every(key=>Object.hasOwn(value,key))
  ||value.version!=='dlkt-nf-1'||typeof value.development!=='number'||![0,1,2,3].includes(value.development)
  ||typeof value.essential!=='boolean'||value.essential!==(value.development===3)
  ||typeof value.localReference!=='boolean'||typeof value.relevance!=='number'||![0,2,4,10,12].includes(value.relevance)
  ||typeof value.discovered!=='boolean'||typeof value.headline!=='number'||![0,1,2].includes(value.headline)
  ||typeof value.frontpage!=='boolean'||value.frontpage&&!value.discovered||!stamp(value.publishedAt)
  ||typeof value.sourceId!=='string'||value.sourceId.length<1||value.sourceId.length>200||/[<>\u0000-\u001f\u007f]/u.test(value.sourceId))return false;
 // Local records have article-place evidence but no global headline ranking.
 return !value.localReference||(value.development===1&&!value.essential&&value.relevance===0&&!value.discovered&&value.headline===0&&!value.frontpage);
}
/** Array.sort convention: the stronger supported evidence comes first. */
export function compareNewsOrderPriority(a:NewsOrderEvidence,b:NewsOrderEvidence):number {
 return b.development-a.development||Number(b.essential)-Number(a.essential)
  ||Number(b.localReference)-Number(a.localReference)||b.relevance-a.relevance
  ||Number(b.discovered)-Number(a.discovered)||Number(b.headline===2)-Number(a.headline===2)
  ||Number(b.frontpage)-Number(a.frontpage)||b.headline-a.headline;
}
/** Append the stable item/story identity if two groups retain the same source. */
export function compareNewsOrderStable(a:NewsOrderEvidence,b:NewsOrderEvidence):number {
 return Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||(a.sourceId<b.sourceId?-1:a.sourceId>b.sourceId?1:0);
}
