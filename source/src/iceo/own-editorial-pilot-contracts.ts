import {createHash} from 'node:crypto';
import {isUuid} from '../data/guards.js';
import {LOCALES,type Locale} from '../i18n/locale.js';
import {findCity} from '../local/cities.js';
import {validNewsStorySource,type NewsStorySource} from './news-page-contracts.js';
import {isWithdrawnNewsUrl} from './news-sources.js';
import {reviewedEvidenceDigest} from './reviewed-event-briefs.js';
import {newsroomRevisionPayload,parseNewsroomReadings,type NewsroomReading} from './newsroom-readings.js';
import {prepareNewsroomCatalog} from './newsroom-preparation.js';

export const OWN_PILOT_MODEL='google/gemini-3.5-flash-lite' as const;
export const OWN_PILOT_PROVIDER='vertex' as const;
export const OWN_PILOT_POLICY='gemini-3.5-flash-lite-full-context-1' as const;
export const OWN_PILOT_PROJECT='prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P' as const;
// Google documents 1,048,576 input tokens. Gateway's 1M label is rounded.
// Reserve the entire provider context, never a character/token estimate.
export const OWN_PILOT_INPUT_MAX=1_048_576;
export const OWN_PILOT_OUTPUT_MAX=16_384;
export const OWN_PILOT_NATIVE_OUTPUT_MAX=65_536;
// Financial reservation also covers the native output ceiling if an upstream
// unexpectedly ignores the lower operational max_tokens request.
export const OWN_PILOT_RESERVE_NANO_USD=478_412_800;
export const OWN_PILOT_CEILING_NANO_USD=1_000_000_000;
export const OWN_PILOT_MAX_DISPATCHES=2;
export const OWN_PILOT_MAX_BODY_BYTES=196_608;
export const OWN_PILOT_MAX_RESPONSE_BYTES=262_144;
export const OWN_PILOT_LOCALES:readonly Locale[]=Object.freeze(LOCALES.map(locale=>locale.code));

export class OwnEditorialPilotError extends Error {
 constructor(readonly code:string){super(code);}
}
export function pilotFail(code:string):never {throw new OwnEditorialPilotError(code);}
export const pilotRecord=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value);
export const pilotExact=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>pilotRecord(value)
 &&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
export const pilotHash=(value:string):string=>createHash('sha256').update(value,'utf8').digest('hex');
export const pilotDigest=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);
export const pilotInteger=(value:unknown,max=Number.MAX_SAFE_INTEGER):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=max;
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length>0&&value.length<=max
 &&value.trim()===value&&!/[\u0000-\u001f\u007f]/u.test(value);
const instant=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value)
 &&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;

export interface OwnEditorialFact {readonly claim:string;readonly sourceUrls:readonly string[]}
export interface OwnEditorialDossier {
 readonly version:'dlkt-own-editorial-dossier-1';
 readonly key:string;readonly url:string;readonly evidenceSha256:string;readonly cityId:string|null;
 readonly basis:'singleton'|'shared-event';readonly sources:readonly NewsStorySource[];
 readonly facts:readonly OwnEditorialFact[];
 readonly evidence:readonly {readonly url:string;readonly note:string}[];
 readonly capture:Readonly<{sha256:string;gitCommitSha:string;manifestSha256:string;receivedAt:number}>;
}

/** The complete capture is checked by the existing authoring tool. This second
 * gate rechecks the exact originals at the actual operation time. Historical
 * page receipts do not stamp a new observedAt or extend an original's lease. */
export async function checkedOwnEditorialDossier(value:unknown,now:number):Promise<OwnEditorialDossier>{
 if(!pilotInteger(now)||!pilotExact(value,['version','key','url','evidenceSha256','cityId','basis','sources','facts','evidence','capture'])
  ||value.version!=='dlkt-own-editorial-dossier-1'||!text(value.key,160)||!text(value.url,3000)||!pilotDigest(value.evidenceSha256)
  ||!(value.cityId===null||typeof value.cityId==='string')||!Array.isArray(value.sources)||value.sources.length<1||value.sources.length>32
  ||!Array.isArray(value.facts)||value.facts.length<1||value.facts.length>24||!Array.isArray(value.evidence)
  ||Buffer.byteLength(JSON.stringify(value),'utf8')>OWN_PILOT_MAX_BODY_BYTES)pilotFail('PILOT_DOSSIER_INVALID');
 const city=value.cityId===null?undefined:findCity(value.cityId)??undefined;
 if(value.cityId!==null&&!city)pilotFail('PILOT_DOSSIER_INVALID');
 const sources:NewsStorySource[]=[],urls=new Set<string>(),ids=new Set<string>();
 for(const source of value.sources){
  if(!validNewsStorySource(source,now,city)||urls.has(source.card.sourceUrl)||ids.has(source.card.id)
   ||isWithdrawnNewsUrl(source.card.sourceUrl))pilotFail('PILOT_SOURCE_INVALID');
  urls.add(source.card.sourceUrl);ids.add(source.card.id);sources.push(structuredClone(source));
 }
 const primary=sources.find(source=>source.card.sourceUrl===value.url);
 if(!primary||await reviewedEvidenceDigest(sources)!==value.evidenceSha256)pilotFail('PILOT_SOURCE_CHANGED');
 if(sources.length===1){
  const key=primary.kind==='global'?'article:'+primary.card.id:'local:'+primary.card.id;
  if(value.basis!=='singleton'||value.key!==key)pilotFail('PILOT_SOURCE_MEMBERSHIP');
 }else if(value.basis!=='shared-event'||!/^story:[a-f0-9]{64}$/u.test(value.key))pilotFail('PILOT_SOURCE_MEMBERSHIP');
 const facts:OwnEditorialFact[]=[],cited=new Set<string>();
 for(const fact of value.facts){
  if(!pilotExact(fact,['claim','sourceUrls'])||!text(fact.claim,1000)||!Array.isArray(fact.sourceUrls)
   ||fact.sourceUrls.length<1||fact.sourceUrls.length>32||new Set(fact.sourceUrls).size!==fact.sourceUrls.length
   ||!fact.sourceUrls.every((url):url is string=>typeof url==='string'&&urls.has(url)))pilotFail('PILOT_FACT_INVALID');
  for(const url of fact.sourceUrls)cited.add(url);
  facts.push({claim:fact.claim,sourceUrls:[...fact.sourceUrls]});
 }
 const evidence:{url:string;note:string}[]=[],evidenceUrls=new Set<string>();
 for(const ref of value.evidence){
  if(!pilotExact(ref,['url','note'])||typeof ref.url!=='string'||!urls.has(ref.url)||evidenceUrls.has(ref.url)||!text(ref.note,400))
   pilotFail('PILOT_EVIDENCE_INVALID');
  evidenceUrls.add(ref.url);evidence.push({url:ref.url,note:ref.note});
 }
 if(evidenceUrls.size!==urls.size||cited.size!==urls.size)pilotFail('PILOT_SOURCE_MEMBERSHIP');
 const capture=value.capture;
 if(!pilotExact(capture,['sha256','gitCommitSha','manifestSha256','receivedAt'])||!pilotDigest(capture.sha256)
  ||typeof capture.gitCommitSha!=='string'||!/^[a-f0-9]{40}$/u.test(capture.gitCommitSha)||!pilotDigest(capture.manifestSha256)
  ||!pilotInteger(capture.receivedAt,now))pilotFail('PILOT_CAPTURE_INVALID');
 return {version:'dlkt-own-editorial-dossier-1',key:value.key,url:value.url,evidenceSha256:value.evidenceSha256,
  cityId:value.cityId,basis:value.basis,sources,facts,evidence,
  capture:{sha256:capture.sha256,gitCommitSha:capture.gitCommitSha,manifestSha256:capture.manifestSha256,receivedAt:capture.receivedAt}};
}
export function ownEditorialDossierHash(dossier:OwnEditorialDossier):string{return pilotHash(JSON.stringify(dossier));}
export function ownEditorialDossierExpiry(dossier:OwnEditorialDossier):number {
 return Math.min(...dossier.sources.map(source=>source.kind==='global'
  ?Math.min(Date.parse(source.card.observedAt)+3_600_000,Date.parse(source.card.date)+86_400_000)
  :Date.parse(source.card.news?.validUntil??'')));
}

/** Parsing does not create authority. Only a future server-owned activation may
 * supply this separately approved, exact-dossier decision. No approval ships. */
export interface OwnEditorialPilotApproval {
 readonly version:'dlkt-own-editorial-pilot-approval-1';readonly decisionId:string;
 readonly projectId:typeof OWN_PILOT_PROJECT;readonly operatorId:string;readonly dossierSha256:string;
 readonly policy:typeof OWN_PILOT_POLICY;readonly approvedAt:string;readonly expiresAt:string;
 readonly maxDispatches:2;readonly maxNanoUsd:1_000_000_000;
}
export function checkedOwnEditorialApproval(value:unknown,now:number):OwnEditorialPilotApproval {
 if(!pilotInteger(now)||!pilotExact(value,['version','decisionId','projectId','operatorId','dossierSha256','policy','approvedAt','expiresAt','maxDispatches','maxNanoUsd'])
  ||value.version!=='dlkt-own-editorial-pilot-approval-1'||!pilotDigest(value.decisionId)||value.projectId!==OWN_PILOT_PROJECT
  ||typeof value.operatorId!=='string'||!isUuid(value.operatorId)||value.operatorId!==value.operatorId.toLowerCase()
  ||!pilotDigest(value.dossierSha256)||value.policy!==OWN_PILOT_POLICY||!instant(value.approvedAt)||!instant(value.expiresAt)
  ||Date.parse(value.approvedAt)>now||Date.parse(value.expiresAt)<=now
  ||Date.parse(value.expiresAt)>Date.parse(value.approvedAt)+3_600_000||value.maxDispatches!==OWN_PILOT_MAX_DISPATCHES
  ||value.maxNanoUsd!==OWN_PILOT_CEILING_NANO_USD)pilotFail('PILOT_APPROVAL_INVALID');
 return {version:'dlkt-own-editorial-pilot-approval-1',decisionId:value.decisionId,projectId:OWN_PILOT_PROJECT,operatorId:value.operatorId,
  dossierSha256:value.dossierSha256,policy:OWN_PILOT_POLICY,approvedAt:value.approvedAt,expiresAt:value.expiresAt,maxDispatches:2,maxNanoUsd:1_000_000_000};
}

export interface OwnEditorialVariant {readonly locale:Locale;readonly title:string;readonly summary:string}
export function parseOwnEditorialVariants(value:unknown):readonly OwnEditorialVariant[] {
 if(!pilotExact(value,['readings'])||!Array.isArray(value.readings)||value.readings.length!==OWN_PILOT_LOCALES.length)
  pilotFail('PILOT_OUTPUT_INVALID');
 const rows=new Map<Locale,OwnEditorialVariant>();
 for(const row of value.readings){
  if(!pilotExact(row,['locale','title','summary'])||!OWN_PILOT_LOCALES.some(locale=>locale===row.locale)
   ||!text(row.title,300)||!text(row.summary,1000)||row.title.normalize('NFC').replace(/\s+/gu,' ')===row.summary.normalize('NFC').replace(/\s+/gu,' '))
   pilotFail('PILOT_OUTPUT_INVALID');
  const locale=row.locale as Locale;if(rows.has(locale))pilotFail('PILOT_OUTPUT_INVALID');
  rows.set(locale,{locale,title:row.title,summary:row.summary});
 }
 return OWN_PILOT_LOCALES.map(locale=>rows.get(locale)??pilotFail('PILOT_OUTPUT_INVALID'));
}
export interface OwnEditorialDraftReview {
 readonly status:'requires-editorial-review';readonly requiredPairs:number;
 readonly confirmedPairs:number;readonly pending:readonly Locale[];
 readonly story:Readonly<{url:string;evidenceSha256:string;evidence:OwnEditorialDossier['evidence'];readings:readonly OwnEditorialVariant[]}>;
}
/** A language gate does not certify factual truth or grant publication. */
export async function reviewOwnEditorialVariants(dossier:OwnEditorialDossier,variants:readonly OwnEditorialVariant[]):Promise<OwnEditorialDraftReview>{
 const ready:OwnEditorialVariant[]=[],pending:Locale[]=[];
 for(const variant of parseOwnEditorialVariants({readings:variants})){
  const row:NewsroomReading={key:dossier.key,url:dossier.url,evidenceSha256:dossier.evidenceSha256,
   revision:variant.locale+'-'+'0'.repeat(24),title:variant.title,summary:variant.summary,evidence:dossier.evidence};
  const revised={...row,revision:variant.locale+'-'+pilotHash(newsroomRevisionPayload(row)).slice(0,24)};
  const parsed=parseNewsroomReadings({version:1,locale:variant.locale,rows:[revised]},variant.locale);
  if(!parsed)pilotFail('PILOT_OUTPUT_INVALID');
  const prepared=await prepareNewsroomCatalog(parsed);
  if(prepared.rows.length===1)ready.push(variant);else pending.push(variant.locale);
 }
 return {status:'requires-editorial-review',requiredPairs:OWN_PILOT_LOCALES.length,confirmedPairs:ready.length,pending,
  story:{url:dossier.url,evidenceSha256:dossier.evidenceSha256,evidence:dossier.evidence,readings:ready}};
}
