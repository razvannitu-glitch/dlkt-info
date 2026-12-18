import {readPublisherArticleProof} from './publisher-article-proof.js';
import {atomXhtmlSummaries} from './atom-xhtml-summary.js';
import {editorialTopic} from './editorial-topics.js';
import {cardContent} from './card-validation.js';
import {contextForCard,contextFromPublisherCategories} from './context.js';
import { createHash } from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import {parseDocument, DomUtils, Parser} from 'htmlparser2';
import type { EvidenceCard, Extraction, SourceDefinition } from './contracts.js';
const hash = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('SOURCE_SCHEMA_INVALID');
  return value as Record<string, unknown>;
}
function text(value: unknown, max = 4000): string {
  if (typeof value !== 'string') throw new Error('SOURCE_TEXT_INVALID');
  const clean = value.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (!clean || clean.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(clean) || /\$\{?item\.|__\[unreferenced:[^\]]+\]__/iu.test(clean)) throw new Error('SOURCE_TEXT_INVALID');
  return clean;
}
function date(value: unknown, now: number, dayOnly = false): string {
  const raw = text(value, 100); const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed) || parsed > now + (dayOnly ? 0 : 300_000) || parsed < 0) throw new Error('SOURCE_DATE_INVALID');
  const iso = new Date(parsed).toISOString();
  if (dayOnly && (!/^\d{4}-\d{2}-\d{2}$/u.test(raw) || iso.slice(0,10) !== raw)) throw new Error('SOURCE_DATE_INVALID');
  return dayOnly ? raw : iso;
}
function publicLink(value: unknown, source: SourceDefinition): string {
  const url = new URL(text(value, 3000));
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error('SOURCE_LINK_REJECTED');
  if (source.adapter === 'ecb-rss' && url.hostname !== 'www.ecb.europa.eu') throw new Error('SOURCE_LINK_REJECTED');
  if (source.adapter === 'github-releases' && (url.hostname !== 'github.com' || !url.pathname.startsWith(`/${source.repo ?? ''}/releases/tag/`))) throw new Error('SOURCE_LINK_REJECTED');
  url.pathname = url.pathname.replace(/^\/+/, '/'); url.hash = '';
  return url.href;
}
function makeCard(source: SourceDefinition, now: number, values: Pick<EvidenceCard,'identity'|'title'|'sourceUrl'|'date'|'dateLabel'|'kind'|'boundary'|'deadline'|'version'|'summary'|'byline'|'licenseUrl'|'context'>): EvidenceCard {
  // A repeated headline is not an additional publisher finding. Keep the card and its identity.
  const {summary,...metadata}=values;
  const comparable=(value:string):string=>value.normalize('NFKC').replace(/\s+/gu,' ').trim().toLocaleLowerCase('en').replace(/[.!?…]+$/u,'');
  const retained=summary!==undefined&&comparable(summary)!==comparable(values.title)?{...metadata,summary}:metadata;
  const sourceIds=Object.freeze([source.id]),context=contextForCard({...retained,sourceIds});
  const content=cardContent({...retained,context,publisher:source.publisher});
  return Object.freeze({ ...retained,context,id:hash(values.identity).slice(0,24),topic:source.topic,publisher:source.publisher,sourceIds,observedAt:new Date(now).toISOString(),contentHash:hash(content),attribution:source.attribution,sourceState:'verified' });
}
function ecb(xml: string, source: SourceDefinition, now: number): Extraction {
  if (/<!\s*(DOCTYPE|ENTITY)/iu.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('SOURCE_XML_REJECTED');
  const parsed: unknown = new XMLParser({ ignoreAttributes:false, parseTagValue:false, trimValues:true }).parse(xml);
  const channel = object(object(object(parsed).rss).channel);
  if (text(channel.title) !== 'ECB - European Central Bank') throw new Error('SOURCE_IDENTITY_MISMATCH');
  if (!Array.isArray(channel.item) && channel.item === undefined) return { cards:[], rejected:0, windowed:true };
  const items: unknown[] = Array.isArray(channel.item) ? channel.item : [channel.item];
  if (items.length > 1000) throw new Error('SOURCE_SCHEMA_INVALID');
  const cards: EvidenceCard[]=[]; let rejected=0;
  for (const item of items) { try {
    const row=object(item); const link=publicLink(row.link,source); const title=text(row.title);
    const description=typeof row.description === 'string' ? row.description : '';
    let summary:string|undefined;
    // Reuse the complete description already supplied in the permitted official feed.
    // Invalid or over-budget excerpts never remove an otherwise valid source listing.
    if(description){try{summary=feedText(description,1000);}catch{/* Listing remains available. */}}
    const match = /Closing date:\s*(\d{2})\/(\d{2})\/(\d{4})/iu.exec(description);
    let deadline:string|null=null;
    if (match) { const candidate=`${match[3]}-${match[2]}-${match[1]}`; const millis=Date.parse(candidate); if(Number.isFinite(millis)&&new Date(millis).toISOString().slice(0,10)===candidate) deadline=candidate; }
    const procurement=source.id==='ecb-procurement';
    cards.push(makeCard(source,now,{identity:link,title,sourceUrl:link,date:date(row.pubDate,now),dateLabel:'Published',kind:procurement?'procurement-notice':'publication',deadline,version:null,boundary:procurement?'Official procurement listing, not a guarantee of an open competition or eligibility. Check the notice and its deadline.':'Official publication listing, not investment advice or an independent verification of every statement in the publication.',...(summary!==undefined?{summary}:{})}));
  } catch { rejected++; } }
  return {cards,rejected,windowed:true};
}
function cellar(body: string, source: SourceDefinition, now: number): Extraction {
  const root=object(JSON.parse(body) as unknown); const bindings=object(root.results).bindings;
  if (!Array.isArray(bindings)||bindings.length>100) throw new Error('SOURCE_SCHEMA_INVALID');
  const cards:EvidenceCard[]=[]; let rejected=0;
  for (const item of bindings) { try {
    const row=object(item); const value=(key:string):unknown=>object(row[key]).value;
    const id=text(value('celex'),80);
    if(!/^[0-9A-Z][0-9]{4}[A-Z0-9()/_-]{3,60}$/u.test(id)) throw new Error('CELEX_INVALID');
    const work=new URL(text(value('work'),500));
    if(!['http:','https:'].includes(work.protocol)||work.hostname!=='publications.europa.eu'||!/^\/resource\/cellar\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(work.pathname)||work.username||work.password||work.port||work.search||work.hash) throw new Error('CELLAR_ID_INVALID');
    const lang=object(row.title)['xml:lang']; if(lang!==undefined&&lang!=='en')throw new Error('LANGUAGE_MISMATCH');
    const sourceUrl=`https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:${encodeURIComponent(id)}`;
    cards.push(makeCard(source,now,{identity:`celex:${id}`,title:text(value('title')),sourceUrl,date:date(value('date'),now,true),dateLabel:'Document date',kind:'legal-document',deadline:null,version:null,boundary:'Metadata observed in Cellar. Document date is not evidence of publication, entry into force, adoption today or an obligation for you.'}));
  }catch{rejected++;} }
  return {cards,rejected,windowed:true};
}
function github(body:string,source:SourceDefinition,now:number):Extraction {
  const data:unknown=JSON.parse(body); if(!Array.isArray(data)||data.length>100)throw new Error('SOURCE_SCHEMA_INVALID');
  const cards:EvidenceCard[]=[];let rejected=0;
  for(const item of data){try{
    const row=object(item);
    if(typeof row.draft!=='boolean'||typeof row.prerelease!=='boolean')throw new Error('RELEASE_SCHEMA_INVALID');
    if(row.draft||row.prerelease)continue;
    const tag=text(row.tag_name,100); if(!/^v?\d+\.\d+\.\d+$/u.test(tag))continue;
    const link=publicLink(row.html_url,source);
    if(decodeURIComponent(new URL(link).pathname.split('/').at(-1)??'')!==tag)throw new Error('RELEASE_ID_MISMATCH');
    const name=typeof row.name==='string'&&row.name.trim()?text(row.name):tag;
    cards.push(makeCard(source,now,{identity:link,title:`${source.id==='nextjs'?'Next.js':'Node.js'} · ${name}`,sourceUrl:link,date:date(row.published_at,now),dateLabel:'Published',kind:'software-release',version:tag,deadline:null,boundary:'A published non-prerelease version in the official repository. Review the release notes and compatibility before upgrading; installation is never automatic.'}));
  }catch{rejected++;}}
  return {cards,rejected,windowed:true};
}
/** Discard executable markup, keeping a complete publisher excerpt within the public field budget. */
function feedText(value: unknown, maximum: number): string {
  const raw=text(value,20000);
  const document=parseDocument(raw,{decodeEntities:true});
  for(const node of DomUtils.findAll(n=>['script','style','iframe','object','template'].includes(n.name),document.children))DomUtils.removeElement(node);
  return text(DomUtils.textContent(document),maximum);
}
function firstFeedParagraph(value:string,visualBreaks:boolean):string|undefined {
 const document=parseDocument(value,{decodeEntities:true});
 const paragraph=DomUtils.findOne(node=>node.name==='p',document.children);
 if(!paragraph)return undefined;
 if(!visualBreaks)return feedText(DomUtils.getOuterHTML(paragraph),1000);
 const suppressed=(node:{readonly attribs:Record<string,string>}):boolean=>
  ['hidden','inert','style'].some(attribute=>Object.hasOwn(node.attribs,attribute))||node.attribs['aria-hidden']?.toLowerCase()==='true';
 const hiddenContent=(node:{readonly name:string;readonly attribs:Record<string,string>}):boolean=>
  suppressed(node)||['template','noscript'].includes(node.name);
 if(suppressed(paragraph))return undefined;
 for(let ancestor=DomUtils.getParent(paragraph);ancestor;ancestor=DomUtils.getParent(ancestor)){
  if('name' in ancestor&&(hiddenContent(ancestor)||['script','style','iframe','object'].includes(ancestor.name)))return undefined;
 }
 // SAnews uses consecutive direct <br> elements for publisher paragraphs.
 // Only the first visual paragraph is approved. A single break preserves its
 // qualification; an empty or overlong first paragraph never selects a later one.
 const parts:string[]=[];let breaks=0,ended=false;
 for(const node of paragraph.children){
  if(node.type==='tag'&&(hiddenContent(node)||DomUtils.findOne(hiddenContent,node.children)))return undefined;
  if(node.type==='tag'&&node.name==='br'){
   // Only the observed unstyled delimiter establishes a visual boundary.
   if(Object.keys(node.attribs).length)return undefined;
   if(++breaks===2){ended=true;break;}
   parts.push(' ');
  }else if(node.type==='comment'){
   continue;
  }else{
   if(node.type!=='text'||node.data.trim())breaks=0;
   parts.push(DomUtils.getOuterHTML(node));
  }
 }
 const summary=feedText(parts.join(''),1000);
 if(ended&&(!/[.!?]$/u.test(summary)||/["“”„«»]|(?:^|\s)['‘][^\s]|\.{3}|…/u.test(summary)))return undefined;
 return summary;
}
function effSource(source:SourceDefinition):boolean {
 return source.id==='eff-digital'&&source.publisher==='Electronic Frontier Foundation'
  &&source.endpoint==='https://www.eff.org/rss/updates.xml'&&source.termsUrl==='https://www.eff.org/copyright'
  &&source.feed?.credits==='creator'&&source.feed.licenseUrl==='https://creativecommons.org/licenses/by/4.0/';
}

/** EFF emits one Dublin Core element per author. Keep all names in source order
 * or reject the row. A changed credit changes the hash of the same article. */
function effCoauthors(creators:readonly unknown[],rss:unknown,channel:Record<string,unknown>,row:Record<string,unknown>):string {
 if(object(rss)['@_xmlns:dc']!=='http://purl.org/dc/elements/1.1/'
  ||Object.hasOwn(channel,'@_xmlns:dc')||Object.hasOwn(row,'@_xmlns:dc')||creators.length<2||creators.length>6)throw Error('SOURCE_CREDITS_INVALID');
 const authors=creators.map(value=>{
  const name=text(value,200);
  if(!/^\p{L}[\p{L}\p{M} .'-]{2,199}$/u.test(name)||/\b(?:guest|anonymous|unknown|uncredited)\b/iu.test(name))throw Error('SOURCE_CREDITS_INVALID');
  return name;
 });
 if(new Set(authors.map(name=>name.toLowerCase())).size!==authors.length)throw Error('SOURCE_CREDITS_INVALID');
 return text(new Intl.ListFormat('en').format(authors),590);
}

/** EFF's published copyright policy permits attributed original material,
 * not material from third parties or explicitly excluded works.
 * The reviewed RSS endpoint supplies the article body rather than a short
 * description (observed 11 Dec 2026). Admit one intact author-attributed lead
 * only from the known body structure. Never cut to a character limit or infer
 * authority to transmit the article to a translation provider. */
function effPublisherLead(value:unknown,source:SourceDefinition,credits:{readonly byline:string;readonly licenseUrl?:string}|null,sourceUrl:string,coauthored:boolean):string|undefined {
 if(!effSource(source)||credits?.licenseUrl!=='https://creativecommons.org/licenses/by/4.0/'
  ||(!coauthored&&!/^By \p{L}[\p{L}\p{M} .'-]{2,589}$/u.test(credits.byline))
  ||!/^https:\/\/www\.eff\.org\/deeplinks\/20\d\d\/(?:0[1-9]|1[0-2])\/[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(sourceUrl)
  ||typeof value!=='string'||value.length>20000)return undefined;
 const document=parseDocument(value,{decodeEntities:true});
 const hasClass=(node:{readonly attribs?:Record<string,string>},name:string):boolean=>(node.attribs?.class??'').split(/\s+/u).includes(name);
 const bodies=DomUtils.findAll(n=>n.name==='div'&&hasClass(n,'field--name-body'),document.children);
 // The publisher sometimes embeds another node after the lead. Only the
 // observed panel structure is secondary. Two peer bodies remain ambiguous.
 const body=bodies[0];if(!body||bodies.length>2)return undefined;
 const secondary=bodies[1];
 const items=DomUtils.findAll(n=>n.name==='div'&&hasClass(n,'field__item'),body.children);
 const entry=items[0];if(!entry)return undefined;
 if(secondary){
  const container=DomUtils.getParent(secondary);
  if(!container||!('name' in container)||container.name!=='div'||!hasClass(container,'node__content'))return undefined;
  const panel=DomUtils.getParent(container);
  if(!panel||!('name' in panel)||panel.name!=='div'||!hasClass(panel,'panel-pane')||!hasClass(panel,'pane-entity-view')
    ||!hasClass(panel,'pane-node')||DomUtils.getParent(panel)!==entry)return undefined;
  if(items.slice(1).some(item=>!DomUtils.existsOne(n=>n===item,panel.children)))return undefined;
 }else if(items.length!==1)return undefined;
 const exception=/\b(?:all rights reserved|except (?:where|as) (?:otherwise )?(?:noted|indicated)|used with permission|reprinted (?:from|with)|republished (?:from|with)|reproduced (?:from|with)|no derivatives|not (?:licensed|covered) (?:under|by)|guest (?:post|author)|cross[- ]posted)\b/iu;
 if(exception.test(DomUtils.textContent(document)))return undefined;
 const first=entry.children.find(node=>node.type==='tag'||node.type==='text'&&Boolean(node.data.trim()));
 if(first?.type!=='tag'||first.name!=='p'||DomUtils.findOne(n=>!['a','span','strong','em','b','i','br'].includes(n.name),first.children))return undefined;
 const summary=feedText(DomUtils.getOuterHTML(first),1000);
 // Links are not copied as markup; quotation, truncation and unclear text remain unadmitted.
 if(/["“”„«»]|(?:^|\s)['‘][^\s]|\[\s*…\s*\]|\[\s*\.\.\.\s*\]|(?:\.\.\.|…)$/u.test(summary)
  ||exception.test(summary)||(summary.match(/\p{L}+/gu)?.length??0)<12||!/[.!?]$/u.test(summary))return undefined;
 return summary;
}

function feedLink(value:unknown,source:SourceDefinition,home=false):string {
  const config=source.feed;if(!config)throw new Error('SOURCE_FEED_CONFIG_INVALID');
  const raw=text(value,3000);
  // Decode escaped ampersands without allowing the HTML parser to rewrite a URL's path.
  if(/[<>]/u.test(raw))throw new Error('SOURCE_LINK_REJECTED');
  const decoded=DomUtils.textContent(parseDocument(raw,{decodeEntities:true}));
  if(/[<>\s\\\u0000-\u001f\u007f]/u.test(decoded))throw new Error('SOURCE_LINK_REJECTED');
  const url=new URL(decoded);
  if(url.username||url.password||url.port)throw new Error('SOURCE_LINK_REJECTED');
  if(url.protocol==='http:'&&config.allowHttpLinks&&url.hostname===new URL(config.homeOrigin).hostname)url.protocol='https:';
  if(url.protocol!=='https:'||!(home?[config.homeOrigin]:config.articleOrigins).includes(url.origin))throw new Error('SOURCE_LINK_REJECTED');
  if(home){if(config.homeUrl?url.href!==config.homeUrl:url.pathname!==(config.homePath??'/')||Boolean(url.search)||Boolean(url.hash))throw new Error('SOURCE_IDENTITY_MISMATCH');}
  else{
    if(!config.articlePaths.some(prefix=>url.pathname.startsWith(prefix)))throw new Error('SOURCE_LINK_REJECTED');
    for(const key of url.searchParams.keys())if(!config.trackingQueryKeys?.includes(key))throw new Error('SOURCE_LINK_REJECTED');
    url.search='';url.hash='';
  }
  return url.href;
}
function atomLink(value:unknown):string {
  const links:unknown[]=Array.isArray(value)?value:[value];
  const selected=links.map(object).filter(link=>link['@_rel']==='alternate'&&link['@_type']==='text/html');
  if(selected.length!==1)throw new Error('SOURCE_LINK_REJECTED');
  return text(selected[0]?.['@_href'],3000);
}
function feedCredits(row:Record<string,unknown>,source:SourceDefinition):{readonly byline:string;readonly licenseUrl?:string}|null {
 const config=source.feed;if(!config?.credits)return null;
 if(config.credits==='author-only'){
  if(config.licenseUrl)throw Error('SOURCE_CREDITS_INVALID');
  return {byline:'By '+feedText(row['dc:creator'],200)};
 }
 const licenseUrl=config.licenseUrl;if(!licenseUrl||!['https://creativecommons.org/licenses/by/3.0/','https://creativecommons.org/licenses/by/4.0/'].includes(licenseUrl))throw Error('SOURCE_LICENSE_INVALID');
 if(config.credits==='publisher')return {byline:source.publisher,licenseUrl};
 if(config.credits==='creator')return {byline:'By '+feedText(row['dc:creator'],590),licenseUrl};
 const raw=text(row['content:encoded'],2_097_152);const document=parseDocument(raw,{decodeEntities:true});
 const hasClass=(node:{readonly attribs?:Record<string,string>},name:string):boolean=>(node.attribs?.class??'').split(/\s+/u).includes(name);
 const footers=DomUtils.findAll(n=>hasClass(n,'gv-rss-footer'),document.children);if(footers.length!==1)throw Error('SOURCE_CREDITS_INVALID');
 const sections=DomUtils.findAll(n=>hasClass(n,'text-credits-section'),footers[0]?.children??[]);
 if(sections.length===0||sections.length>6)throw Error('SOURCE_CREDITS_INVALID');
 let written=false;const parts=sections.map(section=>{
  const labels=DomUtils.findAll(n=>hasClass(n,'credit-label'),section.children),names=DomUtils.findAll(n=>hasClass(n,'user-link'),section.children);
  if(labels.length!==1||names.length!==1)throw Error('SOURCE_CREDITS_INVALID');
  const labelNode=labels[0],nameNode=names[0];if(!labelNode||!nameNode)throw Error('SOURCE_CREDITS_INVALID');
  const label=text(DomUtils.textContent(labelNode),80),name=text(DomUtils.textContent(nameNode),200);
  if(!/^(Written|Translated)(?: \([^()]+\))? by$/u.test(label))throw Error('SOURCE_CREDITS_INVALID');
  if(label.startsWith('Written'))written=true;return label+' '+name;
 });
 if(!written)throw Error('SOURCE_CREDITS_INVALID');return{byline:text(parts.join(' · '),600),licenseUrl};
}
const prohibitedXmlDeclaration=/<!\s*(?:DOCTYPE|ENTITY)/iu;

/** NASA embeds entire HTML pages in content:encoded. Only the RSS description is admitted for display.
 * Discard CDATA from this unused field before the normal XML safety check and parsing. */
function nasaMetadataXml(xml:string):string {
  const parts:string[]=[];let retainedFrom=0;
  const parser=new Parser({oncdatastart(){
    const start=parser.startIndex,end=parser.endIndex+1;
    if(!xml.endsWith('<content:encoded>',start)||!xml.startsWith('<![CDATA[',start)
      ||!xml.endsWith(']]>',end)||!xml.startsWith('</content:encoded>',end))return;
    parts.push(xml.slice(retainedFrom,start));retainedFrom=end;
  }},{xmlMode:true,decodeEntities:false});
  parser.end(xml);
  return parts.join('')+xml.slice(retainedFrom);
}

// This APOD listing sometimes contains only the series navigation and a truncated copy of its title.
const apodNavigation='Today’s APOD Archive Submissions Index Search Calendar RSS Education About Discuss APOD Astronomy Picture of the Day Discover the cosmos! Each day a different image or photograph of our fascinating universe is featured, along with a brief explanation written by a professional astronomer.';
function apodNavigationOnly(sourceUrl:string,title:string,summary:string):boolean {
  if(!sourceUrl.startsWith('https://science.nasa.gov/image-article/apod-')
    &&!sourceUrl.startsWith('https://science.nasa.gov/image-article/apod/apod-'))return false;
  const match=/^(APOD: [0-9]{4} [A-Za-z]+ [0-9]{1,2} –) (.+)$/u.exec(title);
  if(!match)return false;
  const prefix='APOD Science APOD '+match[1]+'… '+apodNavigation+' ';
  const cut=' […]';
  if(!summary.startsWith(prefix)||!summary.endsWith(cut))return false;
  const titleFragment=summary.slice(prefix.length,-cut.length);
  return titleFragment.length>0&&Boolean(match[2]?.startsWith(titleFragment));
}

/** Press Corner sometimes identifies its own RSS endpoint with an internal renderer address.
 * This marker is checked as publisher metadata only. It is never used as a destination. */
function commissionRenderer(channel:Record<string,unknown>,source:SourceDefinition):boolean {
  const query=new URL(source.endpoint).searchParams;
  const language=query.get('language')?.toUpperCase(), size=query.get('pagesize')??'10';
  if(!language||channel.language!==language||channel.copyright!=='Copyright European Commission DG COMM'||typeof channel.link!=='string')return false;
  try {
    const link=new URL(channel.link);
    return /^10(?:\.[0-9]{1,3}){3}$/u.test(link.hostname)
      &&channel.link==='https://'+link.hostname+':1051/commission/presscorner/api/rss?language='+language+'&pagesize='+size+'&pagenumber=0';
  }catch{return false;}
}
function reviewedFeed(body:string,source:SourceDefinition,now:number):Extraction {
  const config=source.feed;
  if(!config||!Number.isFinite(now)||body.length>2_097_152)throw new Error('SOURCE_FEED_CONFIG_INVALID');
  if(source.id==='nasa-news'&&prohibitedXmlDeclaration.test(body)){
    if(XMLValidator.validate(body)!==true)throw new Error('SOURCE_XML_REJECTED');
    body=nasaMetadataXml(body);
  }
  if(prohibitedXmlDeclaration.test(body)||XMLValidator.validate(body)!==true)throw new Error('SOURCE_XML_REJECTED');
  const parsed:unknown=new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:true}).parse(body);
  const root=object(parsed),channel=config.format==='rss'?object(object(root.rss).channel):object(root.feed);
  if(config.format==='atom'&&channel['@_xmlns']!=='http://www.w3.org/2005/Atom')throw new Error('SOURCE_IDENTITY_MISMATCH');
  if(feedText(channel.title,300)!==config.title)throw new Error('SOURCE_IDENTITY_MISMATCH');
  const pairedEdition=source.id==='ec-press'&&new URL(source.endpoint).searchParams.has('pagesize');
  if(pairedEdition && (channel.language!==new URL(source.endpoint).searchParams.get('language')?.toUpperCase() ||
      channel.copyright!=='Copyright European Commission DG COMM'))throw Error('SOURCE_IDENTITY_MISMATCH');
  const internalSelfLink=source.id==='ec-press'&&commissionRenderer(channel,source);
  if(!internalSelfLink)feedLink(config.format==='rss'?channel.link:atomLink(channel.link),source,true);
  const values=config.format==='rss'?channel.item:channel.entry;
  const items:unknown[]=values===undefined?[]:Array.isArray(values)?values:[values];
  if(items.length>200)throw new Error('SOURCE_SCHEMA_INVALID');
  const xhtmlSummaries=config.format==='atom'&&config.summary==='summary'?atomXhtmlSummaries(body,items.length):[];
  const cards:EvidenceCard[]=[];let rejected=0;
  for(const [index,item] of items.entries()){try{
    const row=object(item),rawDate=text(row[config.dateField],100);
    if(config.format==='rss'&&config.requireDateTimezone&&!/\d{1,2}:\d{2}(?::\d{2})?\s+(?:GMT|UTC|[+-]\d{4})$/u.test(rawDate))throw new Error('SOURCE_DATE_INVALID');
    if(config.format==='atom'&&!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(rawDate))throw new Error('SOURCE_DATE_INVALID');
    const published=date(rawDate,now);
    if(Date.parse(published)<now-config.windowDays*86_400_000)continue;
    const categories:unknown[]=Array.isArray(row.category)?row.category:row.category===undefined?[]:[row.category];
    if(config.excludeCategories?.some(label=>categories.some(category=>typeof category==='string'&&feedText(category,200)===label)))continue;
    const creators=row['dc:creator'];
    const coauthored=effSource(source)&&Array.isArray(creators);
    const credits=feedCredits(coauthored?{...row,'dc:creator':effCoauthors(creators,root.rss,channel,row)}:row,source);
    const countryTags=categories.flatMap(category=>{
      if(typeof category==='string')return [category];
      if(category!==null&&typeof category==='object'&&!Array.isArray(category)){
        const entry=category as Record<string,unknown>,value=entry['#text'];
        if(Object.keys(entry).every(key=>key==='#text'||key.startsWith('@_'))&&typeof value==='string')return [value];
      }
      return [];
    });
    const context=contextFromPublisherCategories(source.id,countryTags);
    let titleValue:unknown=row.title,linkValue:unknown=config.format==='rss'?row.link:atomLink(row.link);
    // FTC's reviewed feed nests the canonical link inside its title element.
    if(source.id==='ftc-consumer'&&typeof row.title!=='string'){
      const wrapper=object(row.title);if(Object.keys(wrapper).join(',')!=='a')throw Error('SOURCE_SCHEMA_INVALID');
      const anchor=object(wrapper.a);if(Object.keys(anchor).some(key=>!['#text','@_href','@_hreflang'].includes(key)))throw Error('SOURCE_SCHEMA_INVALID');
      if(anchor['@_hreflang']!==undefined&&anchor['@_hreflang']!=='en')throw Error('SOURCE_SCHEMA_INVALID');
      titleValue=anchor['#text'];linkValue=anchor['@_href'];
    }
    const sourceUrl=feedLink(linkValue,source);
    if((internalSelfLink||pairedEdition)&&row.guid!==sourceUrl)throw new Error('SOURCE_IDENTITY_MISMATCH');
    let summary:string|undefined,effLead=false;
    // Long or missing descriptions retain their listing; they are never cut mid-qualification.
    if(row[config.summary]!==undefined){try{
      const value=row[config.summary];
      if(config.format==='atom'&&typeof value!=='string'){
        const entry=object(value);
        if(entry['@_type']==='html')summary=feedText(entry['#text'],1000);
        else if(entry['@_type']==='xhtml')summary=text(xhtmlSummaries[index],1000);
        else if(entry['@_type']===undefined||entry['@_type']==='text')summary=text(entry['#text'],1000);
      }else if(config.summaryMode==='first-paragraph'&&typeof value==='string'){
       summary=firstFeedParagraph(value,source.id==='sanews'&&source.publisher==='SAnews'
        &&source.endpoint==='https://www.sanews.gov.za/south-africa-news-stories.xml');
      }else if(source.id==='eff-digital'){
        if(!coauthored)try{summary=feedText(value,1000);}catch{/* Check the structured lead below. */}
        // Even a short coauthored item requires the same lead and exception checks.
        if(summary===undefined){summary=effPublisherLead(value,source,credits,sourceUrl,coauthored);effLead=summary!==undefined;}
      }else summary=feedText(value,1000);
    }catch{/* Headline and source remain available. */}}
    const title=feedText(titleValue,4000);
    if(source.id==='nasa-news'&&summary&&apodNavigationOnly(sourceUrl,title,summary))summary=undefined;
    const proof=readPublisherArticleProof(source,row,sourceUrl,title);
    const card=makeCard(source,now,{identity:sourceUrl,title,sourceUrl,date:published,dateLabel:config.dateLabel,
      kind:'publication',deadline:null,version:null,boundary:effLead?'EFF complete first publisher paragraph, attributed under CC BY 4.0. Open the linked article for the full context; advocacy, not independent corroboration or legal advice.':config.boundary,...(summary!==undefined?{summary}:{}),...(credits??{}),...(proof??{}),...(context!==undefined?{context}:{})});
    cards.push(Object.freeze({...card,topic:editorialTopic(source.id,source.topic,title,countryTags)}));
  }catch{rejected++;}}
  return{cards,rejected,windowed:true};
}
export function extract(body:string,source:SourceDefinition,now:number):Extraction {
  return source.adapter==='ecb-rss'?ecb(body,source,now):source.adapter==='cellar-sparql'?cellar(body,source,now):source.adapter==='reviewed-feed'?reviewedFeed(body,source,now):github(body,source,now);
}
