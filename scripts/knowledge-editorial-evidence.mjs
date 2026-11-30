import {createHash} from 'node:crypto';
import {parseDocument,DomUtils} from 'htmlparser2';
import {knowledgeClaimAnchors,observeClaimAnchors,isExcludedEvidenceNode,hasExcludedEvidenceAncestor} from './knowledge-claim-evidence.mjs';

const NSW='dlkt-elsewhere-nsw-fuelcheck',NZ='dlkt-elsewhere-nz-unit-pricing',EUROSTAT='dlkt-research-eurostat-ai-education';
const subjects=Object.freeze({
 [NSW]:Object.freeze({origin:'https://www.nsw.gov.au',sourceUrl:"https://www.nsw.gov.au/legal-and-justice/consumer-rights-and-protection/advertising-product-packaging-and-pricing-laws/fuel-pricing-discounts-and-signage/check-fuel-prices",policyUrl:"https://www.nsw.gov.au/nsw-government/about-website/copyright",sourceTitle:'check fuel prices',policyTitle:'copyright',sourceSignals:Object.freeze({
  service:/\bfuelcheck\b/iu,free:/\bfree\b/iu,pricing:/\bfuel prices\b/iu,realTime:/\breal[- ]time\b/iu,driving:/\bnever use your phone while driving\b/iu,
 }),policySignals:Object.freeze({
  licence:/\bcreative commons attribution 4\.0\b/iu,credit:/\bstate of new south wales\b/iu,exceptions:/\bexcept as noted\b/iu,thirdParty:/\bthird[- ]party material\b/iu,marks:/\blogos\b/iu,
 })}),
 [NZ]:Object.freeze({origin:'https://www.comcom.govt.nz',sourceUrl:"https://www.comcom.govt.nz/regulated-industries/grocery/information-for-consumers/",policyUrl:"https://www.comcom.govt.nz/using-our-website/copyright/",sourceTitle:'information for consumers',policyTitle:'copyright',sourceSignals:Object.freeze({
  unitPricing:/\bunit pricing regulations\b/iu,retailerScope:/\bcertain grocery retailers\b/iu,display:/\bdisplay the unit price\b/iu,exception:/\bnot every grocery retailer\b/iu,comparison:/\bcompare products\b/iu,
 }),policySignals:Object.freeze({
  licence:/\bcreative commons attribution 4\.0\b/iu,credit:/\bcommerce commission\b/iu,exceptions:/\bunless indicated otherwise\b/iu,thirdParty:/\bthird part(?:y|ies)\b/iu,marks:/\blogos\b/iu,imagery:/\bimagery\b/iu,
 })}),
 [EUROSTAT]:Object.freeze({origin:'https://ec.europa.eu',sourceUrl:'https://ec.europa.eu/eurostat/web/products-eurostat-news/w/edn-20260210-1',policyUrl:'https://ec.europa.eu/eurostat/help/copyright-notice',sourceTitle:'64% of 16-24-year-olds used ai in 2025',policyTitle:'copyright notice and free re-use of data',sourceSignals:Object.freeze({
  date:/\b10\s+february\s+2026\b/iu,dataset:/\bisoc_ai_iaiu\b/u,educationYouth:/\b39\.3\s*%/u,educationPopulation:/\b9\.4\s*%/u,workYouth:/\b15\.8\s*%/u,workPopulation:/\b15\.1\s*%/u,youngScope:/\b16\s*[-–]\s*24\b/u,populationScope:/\b16\s*(?:to|[-–])\s*74\b/iu,referenceWindow:/\blast\s+3\s+months\b/iu,
 }),policySignals:Object.freeze({
  licence:/\bcreative commons attribution 4\.0 international licence\b/iu,commercial:/\bcommercial or non-commercial purposes\b/iu,credit:/\bsource is acknowledged\b/iu,changes:/\b(?:modifications|changes)\b/iu,documentConditions:/\bindividual copyright notices\b/iu,thirdParty:/\bthird[- ]party\b/iu,disclaimer:/\bnon-responsibility of eurostat\b/iu,
 })}),
});
const sha=value=>createHash('sha256').update(value,'utf8').digest('hex');
const normalize=value=>value.replace(/[\u200B-\u200D\uFEFF]/gu,'').replace(/\s+/gu,' ').trim();
const safeUrl=(value,origin)=>{
 if(typeof value!=='string'||value.length>1000||/[\u0000-\u0020\u007f\\]/u.test(value))return false;
 try{const u=new URL(value);return u.protocol==='https:'&&u.origin===origin&&u.href===value&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname.length>1;}catch{return false;}
};
export function knowledgeEvidenceSubject(id){
 if(typeof id!=='string'||!Object.hasOwn(subjects,id))return null;
 const spec=subjects[id];return Object.freeze({origin:spec.origin,sourceUrl:spec.sourceUrl,policyUrl:spec.policyUrl,sourceSignals:Object.freeze(Object.keys(spec.sourceSignals).sort()),policySignals:Object.freeze(Object.keys(spec.policySignals).sort())});
}
const requestMetadata=response=>({url:response?.url??null,status:response?.status??null,contentType:response?.contentType??null,complete:response?.ok===true&&response.partial===false,bodySha256:typeof response?.text==='string'&&response.ok===true&&response.partial===false?sha(response.text):null});
function visibleText(root){
 if(hasExcludedEvidenceAncestor(root))return '';
 const pending=[root],parts=[];let nodes=0;
 while(pending.length){
  const node=pending.pop();if(++nodes>50000)throw Error('KNOWLEDGE_EVIDENCE_DOM_LIMIT');
  if(node.type==='text'){parts.push(node.data);continue;}
  if(isExcludedEvidenceNode(node))continue;
  if(node.children)for(let i=node.children.length-1;i>=0;i--)pending.push(node.children[i]);
 }
 return normalize(parts.join(' '));
}
/** Bounded structural diagnosis for a single already reviewed public origin.
 * Do not return headings, raw passages, scripts, URLs, or arbitrary attribute
 * values. Structural tokens are only used to locate a future exact container.
 * A diagnostic never constitutes evidence acceptance.
 */
function describeDocument(doc,url,title,signals,anchors){
 const safeToken=value=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,79}$/u.test(value)?value:null;
 const tags=['html','body','main','article','section','div','header','h1','h2','h3'];
 const describe=node=>({tag:tags.includes(node.name)?node.name:'other',id:safeToken(node.attribs?.id),
  role:node.attribs?.role==='main'?'main':node.attribs?.role==='article'?'article':null,
  classes:(node.attribs?.class??'').split(/\s+/u).map(safeToken).filter(Boolean).slice(0,8)});
 const headings=['h1','h2','h3'].flatMap(tag=>DomUtils.getElementsByTagName(tag,doc,true));
 const matching=headings.filter(node=>!hasExcludedEvidenceAncestor(node)&&visibleText(node).toLowerCase()===title);
 const canonicals=DomUtils.getElementsByTagName('link',doc,true).filter(n=>(n.attribs.rel??'').toLowerCase().split(/\s+/u).includes('canonical'));
 const containers=[];
 // Avoid repeated large scans on an abnormal document. Collect at most
 // two exact-title paths, eight ancestors each; never read raw content out.
 for(const heading of matching.slice(0,2)){
  const ancestors=[];let node=heading.parent,depth=0;
  while(node&&depth++<8&&node.name&&node.name!=='html'&&node.name!=='body'){
   if(!hasExcludedEvidenceAncestor(node)){
    const content=visibleText(node);
    const matches=observeClaimAnchors(node,anchors,visibleText);
    ancestors.push({...describe(node),textLength:content.length,mainSha256:sha(content),
     headingCount:DomUtils.getElementsByTagName('h1',node,true).length,
     signals:Object.fromEntries(Object.entries(signals).map(([name,re])=>[name,re.test(content)])),
     claimAnchors:matches});
   }
   node=node.parent;
  }
  containers.push({heading:describe(heading),ancestors});
 }
 return {mainCount:DomUtils.getElementsByTagName('main',doc,true).length,headingCounts:Object.fromEntries(['h1','h2','h3'].map(tag=>[tag,headings.filter(n=>n.name===tag).length])),
  exactVisibleHeadingCount:matching.length,canonicalCount:canonicals.length,exactCanonical:canonicals.length===1&&canonicals[0].attribs.href===url,containers};
}

function inspectPage(response,url,title,signals,anchors,diagnostic=false){
 const metadata=requestMetadata(response);
 const reject=reason=>({...metadata,state:'held',reason});
 if(response?.url!==url||response.status!==200||response.ok!==true||response.partial!==false||!['text/html','application/xhtml+xml'].includes(response.contentType)||typeof response.text!=='string')return reject('page-unavailable-or-incomplete');
 if(Buffer.byteLength(response.text,'utf8')>1_048_576||metadata.bodySha256!==response.sha256)return reject('page-digest-or-size-mismatch');
 try{
  const doc=parseDocument(response.text,{decodeEntities:true});
  const mains=DomUtils.getElementsByTagName('main',doc,true);
  let main=mains.length===1?mains[0]:null;
  // Direct source observation a90c48cd: both exact Eurostat pages have
  // zero main elements, one visible h1, and section#content.ecl-u-pb-xl.
  // Never pick the largest section, a generic div or an ambiguous ID.
  if(main===null&&diagnostic&&mains.length===0){
   const content=DomUtils.findAll(n=>n.attribs?.id==='content',doc.children);
   if(content.length===1&&content[0].name==='section'&&
      (content[0].attribs.class??'').split(/\s+/u).includes('ecl-u-pb-xl'))main=content[0];
  }
  if(main===null)return {...reject('ambiguous-main-content'),...(diagnostic?{structure:describeDocument(doc,url,title,signals,anchors)}:{})};
  if(hasExcludedEvidenceAncestor(main))return reject('main-content-excluded');
  const headings=DomUtils.getElementsByTagName('h1',main,true).map(visibleText);
  if(headings.length!==1||headings[0].toLowerCase()!==title)return {...reject('unexpected-page-heading'),...(diagnostic?{structure:describeDocument(doc,url,title,signals,anchors)}:{})};
  const canonicals=DomUtils.getElementsByTagName('link',doc,true).filter(n=>(n.attribs.rel??'').toLowerCase().split(/\s+/u).includes('canonical'));
  // Finite pilot: require an explicit absolute declaration of this exact page.
  // Never resolve an absent/empty href against the request URL, or accept a
  // relative declaration whose meaning may depend on the document's base tag.
  const canonical=canonicals.length===1?canonicals[0].attribs.href:undefined;
  if(typeof canonical!=='string'||canonical.length===0||canonical!==url)return {...reject('canonical-url-mismatch'),...(diagnostic?{structure:describeDocument(doc,url,title,signals,anchors)}:{})};
  const text=visibleText(main),observations=Object.fromEntries(Object.entries(signals).map(([name,re])=>[name,re.test(text)]));
  const complete=Object.values(observations).every(Boolean);
  // Diagnose only hashes of complete blocks carrying the four target
  // statistics. This does not turn a numeric signal into claim evidence.
  const relevantBlocks=[];
  const onBlock=diagnostic&&url===subjects[EUROSTAT].sourceUrl?(block,digest)=>{
   const matched=Object.fromEntries(['educationYouth','educationPopulation','workYouth','workPopulation'].map(name=>[name,signals[name].test(block)]));
   if(Object.values(matched).some(Boolean)&&relevantBlocks.length<12)relevantBlocks.push({digest,length:block.length,signals:matched});
  }:undefined;
  const claimAnchors=observeClaimAnchors(main,anchors,visibleText,onBlock);
  return {...metadata,state:complete?'observed-for-review':'held',reason:complete?null:'expected-source-signals-missing',canonicalObserved:canonicals.length===1,mainSha256:sha(text),signals:observations,claimAnchors,
   ...(diagnostic?{container:{tag:main.name,id:main.attribs?.id==='content'?'content':null},relevantBlocks}:{})};
 }catch{return reject('page-parse-or-identity-failed');}
}
/** Evidence-only: positive signals cannot establish semantic accuracy,
 * complete applicable terms, translation equivalence or permission.
 * The caller supplies canonical candidate/rights binding and the existing
 * bounded transport and robots parser; no visitor input or automatic admission.
 */
export async function observeKnowledgeEvidence({id,revision,sourceUrl,policyUrl,candidateDigest,get,parseRobots,decideRobots,clock}){
 const base={id,revision,sourceUrl,policyUrl,candidateDigest,activationAllowed:false,semanticReviewRequired:true,rightsReviewRequired:true,translationReviewRequired:true};
 const hold=(reason,extra={})=>({...base,...extra,state:'held',reason});
 const spec=typeof id==='string'&&Object.hasOwn(subjects,id)?subjects[id]:null;
 if(!spec||!Number.isSafeInteger(revision)||revision<1||!/^[a-f0-9]{64}$/u.test(candidateDigest)||!safeUrl(sourceUrl,spec.origin)||!safeUrl(policyUrl,spec.origin)||sourceUrl!==spec.sourceUrl||policyUrl!==spec.policyUrl)return hold('candidate-binding-invalid');
 const started=clock();
 if(!Number.isSafeInteger(started)||started<=0)return hold('clock-invalid');
 const robotsUrl=spec.origin+'/robots.txt';
 const robot=await get(robotsUrl,'robots'),robots=requestMetadata(robot);
 // Conservative pilot: absent, redirected, malformed or ambiguous robots
 // cannot silently grant access, even if a generic parser permits absence.
 if(robot?.url!==robotsUrl||robot.status!==200||robot.ok!==true||robot.partial!==false||robot.contentType!=='text/plain'||typeof robot.text!=='string'||robot.sha256!==robots.bodySha256)return hold('robots-unavailable-or-ambiguous',{robots});
 const policy=parseRobots(robot);
 if(policy?.state!=='observed'||policy.bodyEvidence?.bodyKind!=='text'||policy.groupCount<1||policy.malformedDirectives!==0){
  // Report only finite parser diagnostics, never the received body or rules.
  // This is observability for a failed gate, not a way to override it.
  const allowedReasons=['denial-body','ambiguous-robots-directive','robots-rule-limit'];
  const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=1_048_576?value:null;
  const robotsParsing={reason:allowedReasons.includes(policy?.reason)?policy.reason:'unclassified',
   recognizedLines:count(policy?.recognizedLines),malformedDirectives:count(policy?.malformedDirectives),
   groupCount:count(policy?.groupCount),applicableGroupCount:count(policy?.applicableGroupCount),
   totalRuleCount:count(policy?.totalRuleCount),applicableRuleCount:count(policy?.rules?.length),
   bodyKind:['text','html','markup','rss','atom'].includes(policy?.bodyEvidence?.bodyKind)?policy.bodyEvidence.bodyKind:null};
  return hold('robots-unavailable-or-ambiguous',{robots,robotsParsing});
 }
 const sourceDecision=decideRobots(policy,sourceUrl),policyDecision=decideRobots(policy,policyUrl),access={source:sourceDecision,policy:policyDecision};
 if(sourceDecision?.allowed!==true||policyDecision?.allowed!==true)return hold('robots-not-permitted',{robots,access});
 const diagnoseEurostat=id===EUROSTAT;
 const source=inspectPage(await get(sourceUrl,'article'),sourceUrl,spec.sourceTitle,spec.sourceSignals,knowledgeClaimAnchors(id,'source'),diagnoseEurostat);
 // For this exact one-shot evidence pilot, a structural rejection of the
 // article does not make the separately permitted copyright page inaccessible.
 // Observe its structure within the existing two-article budget, but retain
 // the original source failure and never admit from terms alone.
 if(source.state!=='observed-for-review'&&!(diagnoseEurostat&&source.structure))return hold(source.reason,{robots,access,source});
 const terms=inspectPage(await get(policyUrl,'article'),policyUrl,spec.policyTitle,spec.policySignals,knowledgeClaimAnchors(id,'terms'),diagnoseEurostat);
 if(source.state!=='observed-for-review')return hold(source.reason,{robots,access,source,terms});
 if(terms.state!=='observed-for-review')return hold(terms.reason,{robots,access,source,terms});
 const finished=clock();
 if(!Number.isSafeInteger(finished)||finished<started||finished-started>75_000)return hold('clock-invalid',{robots,access,source,terms});
 return {...base,state:'observed-for-review',reason:null,robots,access,source,terms,observedAt:new Date(finished).toISOString(),candidateIdentity:'exact-laboratory-card-digest-not-admission'};
}

/** Both collection and complete claim coverage are necessary for the dossier
 * workflow to pass. Neither means independent editorial approval. */
export function assessKnowledgeProbeOutcome(reports,expectedIds){
 const valid=Array.isArray(expectedIds)&&expectedIds.length>0&&expectedIds.length<=20&&expectedIds.every(id=>typeof id==='string'&&id.length>0)&&new Set(expectedIds).size===expectedIds.length&&
  Array.isArray(reports)&&reports.length===expectedIds.length&&expectedIds.every(id=>reports.filter(report=>report?.id===id).length===1);
 const collected=valid&&reports.every(report=>report.state==='observed-for-review'&&report.activationAllowed===false);
 const claims=collected&&reports.every(report=>report.claimEvidence?.state==='evidence-ready-for-independent-review'&&report.claimEvidence.activationAllowed===false&&report.claimEvidence.independentReviewRequired===true);
 return Object.freeze({state:collected&&claims?'evidence-ready-for-independent-review':'held',collectionState:collected?'observations-collected':'held',claimState:claims?'complete':'held',complete:collected&&claims,activationAllowed:false});
}
