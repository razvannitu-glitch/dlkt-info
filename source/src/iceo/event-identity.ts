import {createHash} from 'node:crypto';
import type {EvidenceCard} from './contracts.js';

/** Offline, reviewed identities. This contract does not extract or verify facts
 * from arbitrary publisher text and is never an authorization boundary. */
export const EVENT_IDENTITY_VERSION='dlkt-event-identity-1' as const;
export type EventKind='sport-match'|'official-decision'|'product-release'|'public-incident';
export type EventRole='competitor'|'actor'|'subject'|'issuer'|'recipient';
export interface EventParticipant {readonly role:EventRole;readonly entityId:string}
export interface EventIdentity {
 readonly authority:string;readonly eventId:string;readonly kind:EventKind;
 readonly eventDate:string;readonly scopeId:string;readonly locationId:string|null;
 readonly participants:readonly EventParticipant[];
}
export interface ReviewedEventEvidence {
 readonly cardId:string;readonly sourceUrl:string;readonly contentHash:string;
 readonly authorityUrl:string;readonly reviewRef:string;readonly event:EventIdentity;
}
export interface EventFingerprint {
 readonly key:string;readonly signature:string;readonly authority:string;
 readonly eventId:string;readonly reviewRef:string;readonly authorityUrl:string;
}
const KINDS=new Set<string>(['sport-match','official-decision','product-release','public-incident']);
const ROLES=new Set<string>(['competitor','actor','subject','issuer','recipient']);
const lexical=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const digest=(value:unknown):string=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const shape=(value:Record<string,unknown>,keys:readonly string[]):boolean=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const identifier=(value:unknown):value is string=>typeof value==='string'&&value.length<=128&&/^[a-z0-9][a-z0-9._:-]*$/u.test(value);
const hash=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{64}$/u.test(value);
function https(value:unknown):value is string {
 if(typeof value!=='string'||value.length>2048)return false;
 try{const parsed=new URL(value);return parsed.protocol==='https:'&&parsed.hostname.length>0&&!parsed.username&&!parsed.password&&!parsed.port&&!parsed.hash&&parsed.href===value;}catch{return false;}
}
function eventDate(value:unknown):value is string {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/u.test(value))return false;
 const time=Date.parse(value+'T00:00:00.000Z');
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
}
export function normalizeEventIdentity(value:unknown):EventIdentity|null {
 if(!object(value)||!shape(value,['authority','eventId','kind','eventDate','scopeId','locationId','participants'])
  ||!identifier(value.authority)||!identifier(value.eventId)||typeof value.kind!=='string'||!KINDS.has(value.kind)
  ||!eventDate(value.eventDate)||!identifier(value.scopeId)||!(value.locationId===null||identifier(value.locationId))
  ||!Array.isArray(value.participants)||value.participants.length===0||value.participants.length>16)return null;
 const participants:EventParticipant[]=[],seen=new Set<string>();
 for(const participant of value.participants){
  if(!object(participant)||!shape(participant,['role','entityId'])||typeof participant.role!=='string'||!ROLES.has(participant.role)||!identifier(participant.entityId))return null;
  const key=JSON.stringify([participant.role,participant.entityId]);if(seen.has(key))return null;seen.add(key);
  participants.push({role:participant.role as EventRole,entityId:participant.entityId});
 }
 if(value.kind==='sport-match'&&(participants.length!==2||participants.some(p=>p.role!=='competitor')||participants[0]?.entityId===participants[1]?.entityId))return null;
 participants.sort((a,b)=>lexical(a.role,b.role)||lexical(a.entityId,b.entityId));
 return {authority:value.authority,eventId:value.eventId,kind:value.kind as EventKind,eventDate:value.eventDate,
  scopeId:value.scopeId,locationId:value.locationId,participants};
}
/** A canonical authority ID is not a title, translated label, or publication
 * date. Source revision changes invalidate the supplied review. The event key
 * remains stable through source additions; incompatible identity fields must
 * be detected by the comparison layer, not silently overwritten. No URL is fetched. */
export function reviewedEventFingerprint(card:EvidenceCard,evidence:unknown):EventFingerprint|null {
 if(card.kind!=='publication'||card.sourceState!=='verified'||!identifier(card.id)||!hash(card.contentHash)||!https(card.sourceUrl)
  ||!object(evidence)||!shape(evidence,['cardId','sourceUrl','contentHash','authorityUrl','reviewRef','event'])
  ||evidence.cardId!==card.id||evidence.sourceUrl!==card.sourceUrl||evidence.contentHash!==card.contentHash
  ||!https(evidence.authorityUrl)||!identifier(evidence.reviewRef))return null;
 const event=normalizeEventIdentity(evidence.event);if(!event)return null;
 return Object.freeze({key:'event:'+digest([EVENT_IDENTITY_VERSION,event.authority,event.eventId]),
  signature:digest([EVENT_IDENTITY_VERSION,event.kind,event.eventDate,event.scopeId,event.locationId,event.participants]),
  authority:event.authority,eventId:event.eventId,reviewRef:evidence.reviewRef,authorityUrl:evidence.authorityUrl});
}
