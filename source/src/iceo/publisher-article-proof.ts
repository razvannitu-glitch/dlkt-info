import {createHash} from 'node:crypto';
import {DomUtils,parseDocument} from 'htmlparser2';
import type {EvidenceCard,SourceDefinition} from './contracts.js';
import {ARTICLE_TEXT_POLICY} from './editorial-translation-contracts.js';
export const PUBLISHER_TEXT_LICENSE='https://creativecommons.org/licenses/by/4.0/';
export const PUBLISHER_TEXT_TERMS='https://360info.org/how-to-use-our-content/';
const origin='https://360info.org/';
const canonicalArticle=(value:string):boolean=>/^https:\/\/360info\.org\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/u.test(value);
const clean=(value:string):string=>value.normalize('NFC').replace(/\s+/gu,' ').trim();
const digest=(value:unknown):string=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const usableText=(value:string,max:number):boolean=>value.length>0&&value.length<=max
 &&!/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Surrogate}]/u.test(value);
const excluded=/["“”„«»]|(?:^|\s)['‘][^\s]|\b(?:according to|quoted (?:from|by)|reprinted|reproduced (?:from|with)|courtesy of|all rights reserved|used with permission|republication prohibited|no derivatives)\b/iu;
function attestation(url:string,title:string,lead:string,byline:string):string {
 return ARTICLE_TEXT_POLICY+':'+digest([ARTICLE_TEXT_POLICY,'360-news',digest(url).slice(0,24),url,title,lead,byline,PUBLISHER_TEXT_LICENSE]);
}

/** Accept only the publisher's item-level terminal licence and its own matching
 * canonical syndication credit. Feed-wide licensing and embedded media are ignored. */
export function readPublisherArticleProof(source:SourceDefinition,row:Record<string,unknown>,url:string,title:string):{summary:string;byline:string;version:string}|null {
 if(source.id!=='360-news'||source.publisher!=='360info'||source.endpoint!==origin+'feed/'||source.termsUrl!==PUBLISHER_TEXT_TERMS||
  source.feed?.licenseUrl!==PUBLISHER_TEXT_LICENSE||!canonicalArticle(url)||typeof row['content:encoded']!=='string'||
  typeof row['dc:creator']!=='string'||typeof row.title!=='string'||!usableText(title,4000)||excluded.test(title))return null;
 const body=row['content:encoded'],creator=row['dc:creator'];
 if(body.length>256000||creator.length>1500||/[<>]/u.test(row.title))return null;
 const author=parseDocument(creator.replace(/<br\s*\/?\s*>/giu,' · '),{decodeEntities:true});
 if(DomUtils.findOne(n=>!['strong','b','em','i'].includes(n.name),author.children))return null;
 const authorText=clean(DomUtils.textContent(author)).replace(/(?:\s*·\s*)+/gu,' · ').trim().replace(/(?:\s*·)+$/u,'').trim();
 if(!usableText(authorText,590)||!/^\p{L}/u.test(authorText)||!(/\p{L}+[\s-]+\p{L}+/u.test(authorText))
  ||/^(unknown|anonymous|staff|360info)(?:\s*·|$)/iu.test(authorText))return null;
 const doc=parseDocument(body,{decodeEntities:true});
 const elements=doc.children.filter(node=>node.type==='tag'&&clean(DomUtils.textContent(node)));
 const lead=elements[0],notice=elements.at(-2),credit=elements.at(-1);
 if(lead?.type!=='tag'||lead.name!=='p'||notice?.type!=='tag'||notice.name!=='p'||credit?.type!=='tag'||credit.name!=='p')return null;
 if(DomUtils.findOne(n=>!['span','strong','em','b','i'].includes(n.name),lead.children))return null;
 const summary=clean(DomUtils.textContent(lead)),noticeText=clean(DomUtils.textContent(notice));
 if(!usableText(summary,1000)||excluded.test(summary)||summary===title||!/^Originally published under Creative Commons by 360info[™.]?\.?$/u.test(noticeText))return null;
 const all=DomUtils.findAll(n=>n.name==='p'&&clean(DomUtils.textContent(n)).startsWith('Originally published under'),doc.children);
 if(all.length!==1||all[0]!==notice)return null;
 const links=DomUtils.findAll(n=>n.name==='a',notice.children),post=DomUtils.findAll(n=>n.name==='a',credit.children);
 if(links.length!==2||links[0]?.attribs.href!==PUBLISHER_TEXT_LICENSE||clean(DomUtils.textContent(links[0]))!=='Creative Commons'||
  links[1]?.attribs.href!==origin||clean(DomUtils.textContent(links[1]))!=='360info'||post.length!==2||post[0]?.attribs.href!==url||
  clean(DomUtils.textContent(post[0]))!==title||!['https://360info.org',origin].includes(post[1]?.attribs.href??'')||
  clean(DomUtils.textContent(credit))!=='The post '+title+' appeared first on 360.')return null;
 const exceptions=/\b(?:all rights reserved|except (?:where|as) (?:otherwise )?(?:noted|indicated)|republication prohibited|used with permission|reprinted (?:from|with permission)|not (?:licensed|covered) (?:under|by)|no derivatives)\b/iu;
 if(exceptions.test(clean(DomUtils.textContent(doc))))return null;
 const byline='By '+authorText;
 return {summary,byline,version:attestation(url,title,summary,byline)};
}

/** Only called with the independently resolved original from the verified corpus. */
export function verifiedPublisherArticle(card:EvidenceCard):boolean {
 return card.kind==='publication'&&card.dateLabel==='Published'&&card.sourceState==='verified'&&card.sourceIds.length===1&&
  card.sourceIds[0]==='360-news'&&card.publisher==='360info'&&card.licenseUrl===PUBLISHER_TEXT_LICENSE&&
  canonicalArticle(card.sourceUrl)&&card.identity===card.sourceUrl&&card.id===digest(card.identity).slice(0,24)&&
  typeof card.byline==='string'&&card.byline.startsWith('By ')&&typeof card.summary==='string'&&
  card.version===attestation(card.sourceUrl,card.title,card.summary,card.byline);
}
