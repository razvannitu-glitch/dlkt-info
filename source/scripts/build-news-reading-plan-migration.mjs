import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const priorRevision='20261207203000_dlkt_info_reminder_push',revision='20261214192834_dlkt_info_news_reading_plan';
const priorHash='af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223';
const priorVersion='dlkt-info-schema-manifest-11',version='dlkt-info-schema-manifest-12';
const hash=value=>createHash('sha256').update(value).digest('hex'),read=path=>readFileSync(path,'utf8');
const source=read('src/provisioning/readiness-manifest.ts');
const match=source.match(/EXPECTED_SCHEMA_MANIFEST = Object.freeze\((\{[\s\S]*\}) as const\);/u);
if(!match)throw Error('READING_PLAN_BASE_MANIFEST_INVALID');
const manifest=JSON.parse(match[1]),relation='dlkt_info_private.news_reading_plans';
const rpc='public.dlkt_info_news_reading_plan(text, text, jsonb)',cleanup='dlkt_info_private.purge_news_reading_plans()';
const trigger='dlkt_info_private.news_corpus_epochs.dlkt_info_news_plan_cleanup';
if(source.includes("SCHEMA_MANIFEST_VERSION = '"+version+"'")){
 for(const key of ['relations','rls'])manifest[key]=manifest[key].filter(value=>value!==relation);
 for(const key of ['functions','publicFunctions','privateFunctions'])manifest[key]=manifest[key].filter(value=>value!==rpc&&value!==cleanup);
 manifest.triggers=manifest.triggers.filter(value=>value!==trigger);
 for(const key of ['publicAnon','publicAuthenticated','publicService','publicDefiner'])manifest.permissions[key]=manifest.permissions[key].filter(value=>value!==rpc);
 manifest.permissions.privateInvoker=manifest.permissions.privateInvoker.filter(value=>value!==cleanup);
 delete manifest.newsReadingPlanPermissions;
}
if(hash(JSON.stringify({version:priorVersion,manifest}))!==priorHash)throw Error('READING_PLAN_BASE_MANIFEST_DRIFT');
for(const key of ['relations','rls'])manifest[key].push(relation);
manifest.functions.push(cleanup,rpc);manifest.privateFunctions.push(cleanup);manifest.publicFunctions.push(rpc);manifest.triggers.push(trigger);
for(const key of ['publicAnon','publicAuthenticated','publicService','publicDefiner'])manifest.permissions[key].push(rpc);
manifest.permissions.privateInvoker.push(cleanup);
manifest.newsReadingPlanPermissions={relations:[relation],tableRoles:{PUBLIC:[],anon:[],authenticated:[],service_role:[]},policies:[],explicitColumnAcls:[],fixedFunctionSearchPath:'',
 writerAuthentication:'Existing purpose-bound x-dlkt-share-write header on read and put',
 maximumPlans:4096,maximumRetainedJsonBytes:536870912,maximumPlanBytes:4194304,maximumOriginals:5000,retentionSeconds:3600,
 fixedRetentionFromStartedAt:true,todayMidnightCap:true,atomicCanonicalScopeReuse:['epoch','revision','corpusDigest','context','orderVersion'],
 retainedFields:'Immutable identity/order/counts and publisher/URL/publication/check/expiry metadata; no title, summary, body or translation',
 currentEvidenceRequiredForDelivery:true,continuationWrites:false,capacityEvictsActivePlans:false,sourceAcquisition:false,translationAcquisition:false,
 cleanup:'Expired rows only; existing collector staging or new plan admission',
 processCache:{maximumEntries:4,maximumBytes:8388608,mayExtendRetention:false},
};
const fingerprint=hash(JSON.stringify({version,manifest})),counts=Object.fromEntries(['relations','functions','publicFunctions','privateFunctions','rls','policies','triggers'].map(key=>[key,manifest[key].length]));
const prior=read('supabase/migrations/'+priorRevision+'.sql');
const start=prior.toLowerCase().indexOf('create or replace function public.dlkt_info_read_database_readiness()'),end=prior.indexOf('\ndo $post$',start);
if(start<0||end<0)throw Error('READING_PLAN_PRIOR_READINESS_MISSING');
let readiness=prior.slice(start,end).replaceAll(priorRevision,revision).replaceAll(priorHash,fingerprint);
const quote=value=>"'"+value.replaceAll("'","''")+"'";
function array(name,values){const re=new RegExp('  '+name+' text\\[\\] := array\\[[\\s\\S]*?\\]::text\\[\\];');if(!re.test(readiness))throw Error('READING_PLAN_ARRAY_MISSING:'+name);readiness=readiness.replace(re,'  '+name+' text[] := array[\n'+values.map(value=>'    '+quote(value)).join(',\n')+'\n  ]::text[];');}
for(const [name,key] of Object.entries({v_required_relations:'relations',v_required_functions:'functions',v_public_functions:'publicFunctions',v_private_functions:'privateFunctions',v_required_rls:'rls',v_required_policies:'policies',v_required_triggers:'triggers'}))array(name,manifest[key]);
array('v_private_relations',manifest.relations.filter(value=>value.startsWith('dlkt_info_private.')));
for(const [name,key] of Object.entries({v_public_anon_functions:'publicAnon',v_public_authenticated_functions:'publicAuthenticated',v_public_service_functions:'publicService',v_private_authenticated_functions:'privateAuthenticated',v_private_service_functions:'privateService',v_public_definer_functions:'publicDefiner',v_public_invoker_functions:'publicInvoker',v_private_definer_functions:'privateDefiner',v_private_invoker_functions:'privateInvoker'}))array(name,manifest.permissions[key]);
const extra=`  -- Durable plans retain only bounded source references under existing server authority.
  v_private_tables_ok := v_private_tables_ok and coalesce((
    select bool_and(not has_table_privilege(r.name,'dlkt_info_private.news_reading_plans',p.name)
      and not has_table_privilege(r.name,'dlkt_info_private.news_reading_plans',p.name||' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) r(name) cross join unnest(v_table_privileges) p(name)
  ),false) and coalesce((
    select bool_and(not has_any_column_privilege(r.name,'dlkt_info_private.news_reading_plans',p.name)
      and not has_any_column_privilege(r.name,'dlkt_info_private.news_reading_plans',p.name||' WITH GRANT OPTION'))
    from unnest(array['anon','authenticated','service_role']) r(name) cross join unnest(v_column_privileges) p(name)
  ),false) and not exists(select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl
    where c.oid='dlkt_info_private.news_reading_plans'::regclass and acl.grantee=0)
  and not exists(select 1 from pg_attribute a cross join lateral aclexplode(a.attacl) acl
    where a.attrelid='dlkt_info_private.news_reading_plans'::regclass and a.attnum>0 and not a.attisdropped);
  v_search_path_ok := v_search_path_ok and coalesce((select bool_and(p.proconfig @> array['search_path=""']::text[])
    from pg_proc p where p.oid=any(array['public.dlkt_info_news_reading_plan(text,text,jsonb)'::regprocedure,'dlkt_info_private.purge_news_reading_plans()'::regprocedure])),false);
  v_public_rpc_permissions_ok := v_public_rpc_permissions_ok and not exists(select 1 from pg_proc p cross join lateral aclexplode(p.proacl) acl
    where p.oid=any(array['public.dlkt_info_news_reading_plan(text,text,jsonb)'::regprocedure,'dlkt_info_private.purge_news_reading_plans()'::regprocedure]) and acl.grantee=0)
  and coalesce((select bool_and(not has_function_privilege(r.name,p.oid,'EXECUTE WITH GRANT OPTION'))
    from pg_proc p cross join unnest(array['anon','authenticated','service_role']) r(name)
    where p.oid=any(array['public.dlkt_info_news_reading_plan(text,text,jsonb)'::regprocedure,'dlkt_info_private.purge_news_reading_plans()'::regprocedure])),false);
  v_triggers_ok := v_triggers_ok and exists(select 1 from pg_trigger where tgrelid='dlkt_info_private.news_corpus_epochs'::regclass
    and tgname='dlkt_info_news_plan_cleanup' and tgtype=4 and tgenabled in ('O','A')
    and tgfoid='dlkt_info_private.purge_news_reading_plans()'::regprocedure);
`;
if(readiness.split('  v_no_unexpected_objects :=').length!==2)throw Error('READING_PLAN_READINESS_INSERTION_DRIFT');
readiness=readiness.replace('  v_no_unexpected_objects :=',extra+'\n  v_no_unexpected_objects :=');
const pre=`-- Authoritative revision generated by Supabase CLI migration new; complete v11 -> v12 transaction.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
do $pre$
declare prior jsonb:=public.dlkt_info_read_database_readiness();
begin
 if prior->>'ready' is distinct from 'true' or prior->>'schemaFingerprint' is distinct from '${priorHash}'
 or prior->>'schemaRevision' is distinct from '${priorRevision}' then raise exception 'READING_PLAN_BASELINE_INVALID';end if;
end $pre$;
`;
const post=`\ndo $post$
declare receipt jsonb:=public.dlkt_info_read_database_readiness();
begin
 if receipt->>'ready' is distinct from 'true' or receipt->>'schemaFingerprint' is distinct from '${fingerprint}'
 or receipt->>'schemaRevision' is distinct from '${revision}' then raise exception 'READING_PLAN_READINESS_FAILED %',receipt->'checks';end if;
end $post$;
commit;
`;
const outputs={
 ['supabase/migrations/'+revision+'.sql']:pre+'\n'+read('scripts/news-reading-plan-store.sql')+'\n'+readiness+post,
 'src/provisioning/readiness-manifest.ts':`export const DATABASE_READINESS_VERSION = 'dlkt-info-database-readiness-2' as const;
export const SCHEMA_MANIFEST_VERSION = '${version}' as const;
export const DATABASE_READINESS_RPC = 'dlkt_info_read_database_readiness' as const;
export const DATABASE_READINESS_MIGRATION = '${revision}' as const;
// SHA-256 of UTF-8 serializeSchemaManifest(); object/array order is part of this versioned contract.
export const EXPECTED_SCHEMA_FINGERPRINT = '${fingerprint}' as const;
export const EXPECTED_SCHEMA_COUNTS = Object.freeze(${JSON.stringify(counts,null,2)} as const);
export const EXPECTED_SCHEMA_MANIFEST = Object.freeze(${JSON.stringify(manifest,null,2)} as const);
export function serializeSchemaManifest():string{return JSON.stringify({version:SCHEMA_MANIFEST_VERSION,manifest:EXPECTED_SCHEMA_MANIFEST});}
`,
};
for(const [path,value]of Object.entries(outputs)){
 if(process.argv.includes('--check')){if(read(path)!==value)throw Error('READING_PLAN_GENERATED_DRIFT:'+path);}
 else writeFileSync(path,value);
}
console.log(JSON.stringify({revision,version,fingerprint,counts,migrationSha256:hash(outputs['supabase/migrations/'+revision+'.sql'])}));
