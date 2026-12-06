import assert from 'node:assert/strict';
import test from 'node:test';
import {DAILY_FEEDS} from '../.build/src/iceo/daily-feeds.js';
import {extract} from '../.build/src/iceo/extract.js';
import {PUBLISHER_TEXT_LICENSE, PUBLISHER_TEXT_TERMS, verifiedPublisherArticle} from '../.build/src/iceo/publisher-article-proof.js';
import {ARTICLE_TEXT_POLICY,editorialTranslationUrl,parseEditorialTranslationQuery} from '../.build/src/iceo/editorial-translation-contracts.js';
import {editorialTranslationReaderContext} from '../.build/src/iceo/editorial-translation-reader.js';
import {createEditorialTranslationService} from '../.build/src/iceo/editorial-translation-service.js';
import {EDITORIAL_TRANSLATION_TRANSLATOR_VERSION} from '../.build/src/iceo/editorial-translation-configuration.js';
import {grantForOriginal,reviewedSourceRule} from '../.build/src/iceo/editorial-article-grant.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NOW,iso,fixture,providerReply} from './fixtures/editorial-translation.mjs';
const catalog=DAILY_FEEDS.find(s=>s.id==='360-news');
const link='https://360info.org/a-research-finding/',title='A research finding',lead='An independently authored publisher lead.';
const notice='<p><i>Originally published under </i><a href="'+PUBLISHER_TEXT_LICENSE+'"><i>Creative Commons</i></a> by <a href="https://360info.org/">360info</a>.</p>';
const credit='<p>The post <a href="'+link+'">'+title+'</a> appeared first on <a href="https://360info.org">360</a>.</p>';
const body='<p>'+lead+'</p><p>Later reporting.</p>'+notice+credit;
const creator='Research Author <br>Research Institute<br>';
function article({content=body,author=creator,heading=title,channel=''}={}){
 const xml='<rss xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>360</title><link>https://360info.org/</link>'+channel
  +'<item><title>'+heading+'</title><link>'+link+'</link><pubDate>Wed, 02 Dec 2026 11:59:50 GMT</pubDate><dc:creator><![CDATA['+author+']]></dc:creator>'
  +'<description><![CDATA[<p>A syndicated preview combining several paragraphs…</p>]]></description><content:encoded><![CDATA['+content+']]></content:encoded></item></channel></rss>';
 const result=extract(xml,catalog,NOW);assert.equal(result.cards.length,1);return result.cards[0];
}
const policy={type:ARTICLE_TEXT_POLICY,sourceId:'360-news',decisionId:'reviewed-fixture-source',evidenceUrl:PUBLISHER_TEXT_TERMS,licenseUrl:PUBLISHER_TEXT_LICENSE,
 fields:['title','summary'],targetLanguages:LOCALES.map(l=>l.code),translatorVersion:EDITORIAL_TRANSLATION_TRANSLATOR_VERSION,reviewedAt:iso(NOW-5000),
 expiresAt:iso(NOW+120000),sourceMode:'detect',detectionApproved:true,transmissionApproved:true,publicationApproved:true};
test('accepted receipt binds a complete lead, credited party and terminal licence to its canonical original in all reading languages',()=>{
 const card=article();assert.equal(verifiedPublisherArticle(card),true);assert.equal(card.summary,lead);assert.equal(card.byline,'By Research Author · Research Institute');
 for(const field of ['id','identity','sourceUrl','title','summary','byline','licenseUrl','publisher','version'])assert.equal(verifiedPublisherArticle({...card,[field]:'changed'}),false,field);
 assert.equal(verifiedPublisherArticle({...card,sourceIds:['360-news','ec-press']}),false);
 for(const target of LOCALES){
  const q=editorialTranslationReaderContext({kind:'global',card},'3',target.code).query;
  assert.equal(q.articlePolicy,ARTICLE_TEXT_POLICY);assert.deepEqual(parseEditorialTranslationQuery(editorialTranslationUrl(q)),q);
  assert.equal(reviewedSourceRule(policy,target.code),true);
  const grant=grantForOriginal(policy,{kind:'global',card},target.code);
  assert.equal(grant.targetLanguage,target.code);assert.equal(grant.evidenceUrl,card.sourceUrl);assert.equal(grant.revision,card.contentHash);
 }
});
test('ordinary articles stay readable without a mark when a field, licence, location, exception or source identity is ambiguous',()=>{
 for(const options of [
  {content:body.replace(notice,'')},{content:body.replace(notice,''),channel:'<description><![CDATA['+notice+']]></description>'},
  {content:body.replace(notice,'<blockquote>'+notice+'</blockquote>')},{content:body.replace(notice,notice+notice)},
  {content:body.replace('/by/4.0/','/by-nc-nd/4.0/')},{content:body.replace(notice,notice+'<p>Another article.</p>')},
  {content:body.replace('Later reporting.','Paragraph used with permission.')},{content:body.replace(lead,'An interview with <q>another source</q>.')},
  {content:body.replace(lead,'“An external quotation.”')},{content:body.replace(lead,'<a href="https://example.org/">Outside words</a>')},
  {content:body.replace(link,'https://360info.org/different-article/')},{author:'Anonymous'},{heading:'A different headline'},
 ]){
  const card=article(options);assert.equal(card.version,null);assert.equal(verifiedPublisherArticle(card),false);
  assert.equal(editorialTranslationReaderContext({kind:'global',card},'3','ro').query.articlePolicy,undefined);
 }
 for(const patch of [{type:'other'},{sourceId:'other'},{licenseUrl:'https://creativecommons.org/licenses/by-nd/4.0/'},{evidenceUrl:link},{arbitrary:'permit'},{fields:['summary']},
  {targetLanguages:['ro','ro']},{targetLanguages:['*']},{detectionApproved:false},{publicationApproved:false},{decisionId:'*'}]){
  assert.equal(reviewedSourceRule({...policy,...patch},'ro'),false);
 }
});
test('source policy uses one budgeted translation, denies fake client markers and rechecks revoked authority',async()=>{
 const card=article();
 const make=async(grants=[policy],cardPatch=card)=>{
  const item=await fixture({originalPatch:cardPatch,registryPatch:{grants}});
  const results={title:'Rezultatul cercetarii',summary:'Rezumatul cercetarii.'};let calls=0;
  const reader=createEditorialTranslationService(item.env,{corpus:item.corpus,storage:item.storage,now:item.clock,observeFailure:()=>{},
   provider:{async translate(req){calls++;assert.deepEqual(req.input.fields,{title,summary:lead});
    return providerReply(req,results,{title:'en',summary:'en'});}}});
  return {item,reader,query:{...item.query,articlePolicy:ARTICLE_TEXT_POLICY},calls:()=>calls};
 };
 const pass=await make();const first=await pass.reader.read(pass.query);assert.equal(first.status,'translated');
 assert.equal((await pass.reader.read(pass.query)).key,first.key);assert.equal(pass.calls(),1);
 assert.equal((await pass.item.budget()).charges.length,1);
 await pass.item.replaceRights({...pass.item.rights,grants:[],revision:2});
 await assert.rejects(pass.reader.read(pass.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});assert.equal(pass.calls(),1);
 const noPolicy=await make([]);await assert.rejects(noPolicy.reader.read(noPolicy.query),{code:'TRANSLATION_NO_REVIEWED_GRANT'});
 const noHint=await make();await assert.rejects(noHint.reader.read(noHint.item.query),{code:'TRANSLATION_NO_REVIEWED_GRANT'});
 assert.equal(noHint.item.lookups.length,0);assert.equal(noPolicy.item.lookups.length,0);
 const forged=await make([policy],{...card,version:null});
 await assert.rejects(forged.reader.read(forged.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 assert.equal(forged.calls(),0);assert.equal((await forged.item.budget()).charges.length,0);
 const duplicates=await make([policy,{...policy,decisionId:'second-review'}]);
 await assert.rejects(duplicates.reader.read(duplicates.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});assert.equal(duplicates.calls(),0);
 const expired=await make([{...policy,expiresAt:iso(NOW)}]);await assert.rejects(expired.reader.read(expired.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 assert.equal(expired.item.lookups.length,0);assert.equal(expired.calls(),0);
 const refused=await make([policy,{...pass.item.approval,publicationApproved:false}]);
 await assert.rejects(refused.reader.read(refused.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});assert.equal(refused.calls(),0);
});
