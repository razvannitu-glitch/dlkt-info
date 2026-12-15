import {parseDocument} from 'htmlparser2';

type XmlNode=ReturnType<typeof parseDocument>['children'][number];
type XmlElement=Extract<XmlNode,{attribs:Record<string,string>}>;
const ATOM='http://www.w3.org/2005/Atom',XHTML='http://www.w3.org/1999/xhtml';
const inline=new Set(['a','abbr','b','cite','code','em','i','kbd','samp','small','span','strong','u','var']);
const blocks=new Set(['div','p','blockquote','ul','ol','li','dl','dt','dd']);
const element=(node:XmlNode):node is XmlElement=>'attribs' in node;
const whitespace=(node:XmlNode):boolean=>node.type==='comment'||node.type==='text'&&/^[\t\n\r ]*$/u.test(node.data);

function name(node:XmlElement):string|undefined {
 const parts=node.name.split(':');
 return parts.length<=2?parts.at(-1):undefined;
}
function namespace(node:XmlElement):string|undefined {
 const parts=node.name.split(':');
 if(parts.length>2)return undefined;
 const key=parts.length===2?`xmlns:${parts[0]}`:'xmlns';
 for(let current:XmlNode|null=node;current;current=current.parent){
  if(element(current)&&Object.hasOwn(current.attribs,key))return current.attribs[key];
 }
 return undefined;
}
function suppressed(node:XmlElement):boolean {
 return Object.entries(node.attribs).some(([attribute,value])=>{
  const key=attribute.toLowerCase();
  return ['hidden','inert','style'].includes(key)||key.startsWith('on')
   ||key==='aria-hidden'&&value.trim().toLowerCase()!=='false';
 });
}
function description(summary:XmlElement):string|undefined {
 if(namespace(summary)!==ATOM||summary.attribs.type!=='xhtml'||suppressed(summary)
  ||summary.startIndex===null||summary.endIndex===null||summary.endIndex-summary.startIndex+1>20000)return undefined;
 const children=summary.children.filter(node=>!whitespace(node));
 const wrapper=children[0];
 if(children.length!==1||!wrapper||!element(wrapper)||name(wrapper)!=='div'||namespace(wrapper)!==XHTML)return undefined;
 const parts:string[]=[];let nodes=0;
 function visit(node:XmlNode,depth:number):boolean {
  if(++nodes>2048||depth>32)return false;
  if(node.type==='text'){parts.push(node.data);return true;}
  if(node.type==='comment')return true;
  if(node.type==='cdata')return node.children.every(child=>child.type==='text'&&visit(child,depth+1));
  if(!element(node)||namespace(node)!==XHTML||suppressed(node))return false;
  const tag=name(node);
  if(!tag||!inline.has(tag)&&!blocks.has(tag)&&tag!=='br')return false;
  if(tag==='br'){
   if(node.children.some(child=>!whitespace(child)))return false;
   parts.push(' ');return true;
  }
  if(blocks.has(tag))parts.push(' ');
  for(const child of node.children)if(!visit(child,depth+1))return false;
  if(blocks.has(tag))parts.push(' ');
  return true;
 }
 return visit(wrapper,0)?parts.join(''):undefined;
}

/** RFC 4287 §3.1.1.3: XHTML is an ordered XML subtree, not escaped HTML.
 * https://www.rfc-editor.org/rfc/rfc4287.html#section-3.1.1.3
 * The caller has already checked XML validity, DTD rejection, feed identity and
 * input bounds. Associate direct entries before filtering dates or bad listings.
 * Return text only; decoded character data must never be parsed as HTML again. */
export function atomXhtmlSummaries(xml:string,entryCount:number):readonly (string|undefined)[] {
 const document=parseDocument(xml,{xmlMode:true,decodeEntities:true,withStartIndices:true,withEndIndices:true});
 const roots=document.children.filter(element),root=roots[0];
 if(roots.length!==1||!root||root.name!=='feed'||namespace(root)!==ATOM)return [];
 const entries=root.children.filter((node):node is XmlElement=>element(node)&&node.name==='entry');
 if(entries.length!==entryCount)return [];
 return entries.map(entry=>{
  if(namespace(entry)!==ATOM)return undefined;
  const summaries=entry.children.filter((node):node is XmlElement=>element(node)&&node.name==='summary');
  const summary=summaries[0];
  return summaries.length===1&&summary?description(summary):undefined;
 });
}
