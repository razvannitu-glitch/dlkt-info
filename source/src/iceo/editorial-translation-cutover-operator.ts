import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {VercelBlobOperationalLedgerStorage} from '../operational-ledger/storage.js';
import type {OperationalLedgerStorage} from '../operational-ledger/contracts.js';
import {createNewsCorpusStore,type NewsCorpusStore} from './news-corpus-store.js';
import {readEditorialTranslationConfiguration,editorialTranslationBudgetRoot,type EditorialTranslationReadyConfiguration} from './editorial-translation-configuration.js';
import {createEditorialTranslationRightsRegistry} from './editorial-translation-registry.js';
import {EditorialTranslationError,editorialHash,editorialObject} from './editorial-translation-contracts.js';
import {editorialCutoverStatement} from './editorial-translation-cutover.js';
import {enableEditorialArticleDedupe,readEditorialArticleFence,readEditorialLiveReceipts,readPinnedEditorialReceipts} from './editorial-translation-store.js';
import type {NewsStorySource} from './news-page-contracts.js';

const sha=(text:string):string=>createHash('sha256').update(text,'utf8').digest('hex');
const deny=():never=>{throw new EditorialTranslationError('TRANSLATION_STORAGE_UNAVAILABLE');};
export function editorialLiveCutoverConfirmation(configuration:EditorialTranslationReadyConfiguration,cutoverAt:number,archiveSha:string|null=null):string{
 return sha(JSON.stringify(['dlkt-editorial-live-paid-cutover-1',configuration.projectId,configuration.instanceId,
  configuration.budgetId,configuration.registrySha256,cutoverAt,archiveSha]));
}
interface Dependencies {
 readonly storage?:OperationalLedgerStorage;
 readonly corpus?:Pick<NewsCorpusStore,'lookup'>;
 readonly now?:()=>number;
}
/** Private administrative build entry. It is never registered as a public route,
 * never creates a budget and cannot contact the translation supplier. */
export async function activateEditorialArticleDedupeFromLive(environment:Readonly<Record<string,string|undefined>>,dependencies:Dependencies={}):
 Promise<Readonly<{state:'verified';cutoverAt:number;coverageFrom:number;evidenceHash:string;retainedIdentities:number}>|null>{
 const flag=environment.DLKT_INFO_TRANSLATION_DEDUPE_ENABLED;
 if(flag===undefined||flag==='0')return null;
 if(flag!=='1')return deny();
 const configuration=readEditorialTranslationConfiguration(environment);
 if(configuration.state!=='ready')return deny();
 const rawCutover=environment.DLKT_INFO_TRANSLATION_DEDUPE_CUTOVER_MS;
 if(typeof rawCutover!=='string'||!/^\d{13}$/u.test(rawCutover))return deny();
 const cutoverAt=Number(rawCutover),archiveSha=environment.DLKT_INFO_TRANSLATION_DEDUPE_ARCHIVE_SHA256??null;
 if(archiveSha!==null&&!editorialHash(archiveSha))return deny();
 if(environment.DLKT_INFO_TRANSLATION_DEDUPE_CONFIRM!==editorialLiveCutoverConfirmation(configuration,cutoverAt,archiveSha))return deny();
 const clock=dependencies.now??Date.now,now=clock(),storage=dependencies.storage??new VercelBlobOperationalLedgerStorage(configuration.auth);
 const path=editorialTranslationBudgetRoot(configuration.projectId)+'/ledger.json',stored=await storage.read(path);
 if(!stored)return deny();
 let result=readEditorialArticleFence(stored,configuration,now);
 if(!result){
  const corpus=dependencies.corpus??createNewsCorpusStore(environment,fetch,clock);
  if(!corpus)return deny();
  const rights=await createEditorialTranslationRightsRegistry(storage,configuration).read(now);
  const originals:NewsStorySource[]=[],references=new Set<string>();
  for(const grant of rights.grants){
   if(!editorialObject(grant)||typeof grant.cardId!=='string'||!editorialHash(grant.revision)
    ||(grant.cityId!==null&&typeof grant.cityId!=='string'))return deny();
   const reference={id:grant.cardId,revision:grant.revision,...(grant.cityId===null?{}:{cityId:grant.cityId})},identity=JSON.stringify(reference);
   if(references.has(identity))continue;
   if(references.size>=16)return deny();
   references.add(identity);
   const source=await corpus.lookup(reference);
   // Any missing paid original still fails exact receipt matching and the complete month census below.
   if(!source)continue;
   originals.push(source.kind==='global'?{kind:'global',card:source.card}:{kind:'local',card:source.card});
  }
  const archived=archiveSha===null?[]:await readPinnedEditorialReceipts(storage,configuration,archiveSha,now);
  const receipts=await readEditorialLiveReceipts(storage,configuration,stored,now,archived),audit={originals,receipts};
  const amount=sha(stored.body),keys=generateKeyPairSync('ed25519');
  const signature=sign(null,Buffer.from(editorialCutoverStatement(configuration,amount,cutoverAt,audit),'utf8'),keys.privateKey).toString('base64');
  await enableEditorialArticleDedupe(storage,configuration,amount,cutoverAt,clock,{audit:{...audit,signature},
   trustedPublicKey:keys.publicKey.export({type:'spki',format:'pem'}).toString()});
  const persisted=await storage.read(path);
  if(!persisted)return deny();
  result=readEditorialArticleFence(persisted,configuration,clock());
 }
 if(!result||result.cutoverAt!==cutoverAt)return deny();
 return Object.freeze({state:'verified',cutoverAt,coverageFrom:result.coverage.since,evidenceHash:result.coverage.evidenceHash,
  retainedIdentities:result.retainedIdentities});
}
