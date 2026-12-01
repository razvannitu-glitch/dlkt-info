import {safeLink} from './source-links.js';
export {safeLink} from './source-links.js';
import {validCredits} from './credits.js';
import {validArticleSubject,copyArticleSubject} from './article-subject.js';
import {PUBLIC_TOPICS} from './topics.js';
import {validContextForCard} from './context.js';
import type {EvidenceCard,Topic} from './contracts.js';
const TOPICS = PUBLIC_TOPICS;
/** Exact canonical field order shared by extraction and public-card integrity checks. */
export function cardContent(card:Pick<EvidenceCard,'identity'|'title'|'sourceUrl'|'date'|'dateLabel'|'publisher'|'deadline'|'version'|'summary'|'byline'|'licenseUrl'|'context'|'articleSubject'>){
  return {identity:card.identity,title:card.title,sourceUrl:card.sourceUrl,date:card.date,dateLabel:card.dateLabel,publisher:card.publisher,deadline:card.deadline,version:card.version,
    ...(card.summary!==undefined?{summary:card.summary}:{}),...(card.byline!==undefined?{byline:card.byline,licenseUrl:card.licenseUrl}:{}),
    ...(card.context!==undefined?{context:{countries:card.context.countries.map(country=>({code:country.code,name:country.name})),basis:card.context.basis,label:card.context.label,boundary:card.context.boundary}}:{}),...(card.articleSubject!==undefined?{articleSubject:copyArticleSubject(card.articleSubject)}:{})};
}
function object(value:unknown):value is Record<string,unknown>{return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function string(value:unknown,max=4000):value is string{return typeof value==='string'&&value.length<=max;}
function stamp(value:unknown):value is string{return string(value,100)&&Number.isFinite(Date.parse(value));}

/** Closed predicate labels only; never return a rejected value or an upstream message. */
export type CardValidationFailure='object'|'credits'|'id'|'identity'|'title'|'topic'|'kind'|'source-url'
  |'date'|'observed-at'|'date-label'|'publisher'|'summary'|'boundary'|'attribution'|'source-ids'
  |'context'|'article-subject'|'source-state'|'content-hash'|'version'|'deadline';

export function cardValidationFailure(value:unknown):CardValidationFailure|null {
  if(!object(value))return 'object';
  if(!validCredits(value))return 'credits';
  if(!string(value.id,24)||!/^[a-f0-9]{24}$/u.test(value.id))return 'id';
  if(!string(value.identity,3000))return 'identity';
  if(!string(value.title)||value.title.length===0)return 'title';
  if(!TOPICS.includes(value.topic as Topic))return 'topic';
  if(!['publication','legal-document','software-release','procurement-notice'].includes(String(value.kind)))return 'kind';
  if(safeLink(value.sourceUrl)===null)return 'source-url';
  if(!stamp(value.date))return 'date';
  if(!stamp(value.observedAt))return 'observed-at';
  if(!['Published','Document date','Updated'].includes(String(value.dateLabel)))return 'date-label';
  if(!string(value.publisher,300))return 'publisher';
  if(value.summary!==undefined&&(!string(value.summary,1000)||value.summary.length===0))return 'summary';
  if(!string(value.boundary))return 'boundary';
  if(!string(value.attribution))return 'attribution';
  if(!Array.isArray(value.sourceIds)||!value.sourceIds.every(id=>string(id,80)))return 'source-ids';
  if(value.context!==undefined&&!validContextForCard(value.context,value.sourceIds as string[]))return 'context';
  if(value.articleSubject!==undefined&&(value.kind!=='publication'||!validArticleSubject(value.articleSubject,value.sourceUrl)))return 'article-subject';
  if(!['verified','partial','stale'].includes(String(value.sourceState)))return 'source-state';
  if(!string(value.contentHash,64)||!/^[a-f0-9]{64}$/u.test(value.contentHash))return 'content-hash';
  if(value.version!==null&&!string(value.version,100))return 'version';
  if(value.deadline!==null&&!stamp(value.deadline))return 'deadline';
  return null;
}

export function validCard(value:unknown):value is EvidenceCard {
  return cardValidationFailure(value)===null;
}

export function copyCard(card:EvidenceCard):EvidenceCard{
  if(!validCard(card))throw new Error('MEMORY_CARD_INVALID');
  return {id:card.id,identity:card.identity,title:card.title,topic:card.topic,kind:card.kind,sourceUrl:card.sourceUrl,
    publisher:card.publisher,sourceIds:[...card.sourceIds],date:card.date,dateLabel:card.dateLabel,
    observedAt:card.observedAt,contentHash:card.contentHash,boundary:card.boundary,deadline:card.deadline,
    version:card.version,attribution:card.attribution,sourceState:card.sourceState,...(card.summary!==undefined?{summary:card.summary}:{}),...(card.byline!==undefined?{byline:card.byline,licenseUrl:card.licenseUrl}:{}),
    ...(card.context!==undefined?{context:{countries:card.context.countries.map(country=>({code:country.code,name:country.name})),basis:card.context.basis,label:card.context.label,boundary:card.context.boundary}}:{}),...(card.articleSubject!==undefined?{articleSubject:copyArticleSubject(card.articleSubject)}:{})};
}
