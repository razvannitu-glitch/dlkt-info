import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {handleNewsHistoryRefresh,refreshConfiguredHistory} from '../.build/api/news-history-refresh.js';
import {EXPECTED_SCHEMA_FINGERPRINT,DATABASE_READINESS_MIGRATION,EXPECTED_SCHEMA_COUNTS} from '../.build/src/provisioning/readiness-manifest.js';
const secret='controlled-cron-secret-123456789012345678901234567890';
const project='abcdefghijklmnopqrst',instance='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const base={CRON_SECRET:secret,DLKT_INFO_SUPABASE_PROJECT_REF:project,DLKT_INFO_SUPABASE_URL:'https://'+project+'.supabase.co',DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(40),
 DLKT_INFO_DATABASE_INSTANCE_ID:instance,DLKT_INFO_DATA_FOUNDATION_READY:'1',DLKT_INFO_NEWS_HISTORY_ENABLED:'1',DLKT_INFO_NEWS_HISTORY_WRITE_KEY:'A'.repeat(43)};
function output(){
 const headers=new Map();let value;
 return {headers,response:{statusCode:0,setHeader(name,v){headers.set(name.toLowerCase(),v);},end(body){value=JSON.parse(body);}},body:()=>value};
}
test('history worker HTTP boundary rejects unauthenticated, malformed and non-GET requests without execution',async()=>{
 for(const [request,code] of [
  [{method:'GET',url:'/api/news-history-refresh',headers:{}},401],
  [{method:'GET',url:'/api/news-history-refresh',headers:{authorization:'Bearer invalid'}},401],
  [{method:'GET',url:'/api/news-history-refresh',headers:{authorization:['Bearer '+secret]}},401],
  [{method:'POST',url:'/api/news-history-refresh',headers:{authorization:'Bearer '+secret}},405],
  [{method:'GET',url:'/api/news-history-refresh?source=arbitrary',headers:{authorization:'Bearer '+secret}},400],
 ]){
  const out=output();await handleNewsHistoryRefresh(request,out.response,{environment:base,run:async()=>assert.fail('unauthorized execution')});
  assert.equal(out.response.statusCode,code);assert.equal(out.headers.get('cache-control'),'private, no-store');assert.equal(out.headers.get('x-content-type-options'),'nosniff');
 }
});
test('authenticated worker reports blocked runs as 503 and never exposes exception content',async()=>{
 const request={method:'GET',url:'/api/news-history-refresh',headers:{authorization:'Bearer '+secret}};
 for(const [result,code] of [[{state:'disabled',reason:'configuration'},200],[{state:'blocked',reason:'schema'},503],[{state:'completed',purged:0,worker:{state:'blocked',reason:'deadline'}},503],[{state:'completed',purged:0,worker:{state:'idle'}},200]]){
  const out=output();await handleNewsHistoryRefresh(request,out.response,{environment:base,run:async()=>result});
  assert.equal(out.response.statusCode,code);assert.deepEqual(out.body(),result);
 }
 const out=output();await handleNewsHistoryRefresh(request,out.response,{environment:base,run:async()=>{throw Error('private upstream token');}});
 assert.equal(out.response.statusCode,503);assert.deepEqual(out.body(),{error:'NEWS_HISTORY_REFRESH_UNAVAILABLE'});
});
test('disabled and conflicting configuration perform no network requests',async()=>{
 const request=async()=>assert.fail('disabled worker must not contact database');
 assert.deepEqual(await refreshConfiguredHistory({...base,DLKT_INFO_NEWS_HISTORY_ENABLED:'0'},request),{state:'disabled',reason:'configuration'});
 assert.deepEqual(await refreshConfiguredHistory({...base,DLKT_INFO_SCHEMA_TRANSITION_V9:'1'},request),{state:'blocked',reason:'configuration'});
 assert.deepEqual(await refreshConfiguredHistory({...base,DLKT_INFO_NEWS_HISTORY_WRITE_KEY:undefined},request),{state:'blocked',reason:'configuration'});
});
const identity={version:'dlkt-info-system-identity-1',instanceId:instance,productId:'dlkt-info',engineId:'dlkt-info-inphocore-engine-orchestra',dataFoundationVersion:'dlkt-info-data-1',persistenceVersion:'dlkt-info-persistence-2',schemaRevision:'20261113115256_dlkt_info_provisioning_identity_guard',dataRegion:'eu-central-1',dedicated:true,automaticExecution:false,publicCardsEnabled:false};
const checks=Object.fromEntries(['functions','identity','noUnexpectedObjects','policies','privateFunctionPermissions','privateSchema','privateTables','publicDataPermissions','publicRpcPermissions','relations','rls','searchPath','securityDefiner','triggers'].map(key=>[key,true]));
const counts=Object.fromEntries(['relations','functions','rls','policies','triggers'].flatMap(name=>['Expected','Present','Total'].map(suffix=>[name+suffix,EXPECTED_SCHEMA_COUNTS[name]])));
const readiness={version:'dlkt-info-database-readiness-2',instanceId:instance,schemaRevision:DATABASE_READINESS_MIGRATION,schemaFingerprint:EXPECTED_SCHEMA_FINGERPRINT,activationReceipt:createHash('sha256').update(instance+':'+EXPECTED_SCHEMA_FINGERPRINT+':'+DATABASE_READINESS_MIGRATION).digest('hex'),ready:true,counts,checks,automaticExecution:false,publicCardsEnabled:false};
test('worker requires actual database instance and current schema readiness before cleanup',async()=>{
 for(const value of [{...readiness,instanceId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'},{...readiness,schemaFingerprint:'b'.repeat(64)},{...readiness,ready:false,activationReceipt:null},{...readiness,activationReceipt:'a'.repeat(64)}]){
  const calls=[];
  const result=await refreshConfiguredHistory(base,async(url)=>{const name=String(url).split('/').at(-1);calls.push(name);if(name==='dlkt_info_read_system_identity')return Response.json(identity);if(name==='dlkt_info_read_database_readiness')return Response.json(value);assert.fail('unverified schema cannot perform archive operations');});
  assert.deepEqual(result,{state:'blocked',reason:'schema'});assert.deepEqual(calls,['dlkt_info_read_system_identity','dlkt_info_read_database_readiness']);
 }
 const calls=[];
 const result=await refreshConfiguredHistory(base,async(url,init)=>{const name=String(url).split('/').at(-1);calls.push(name);if(name==='dlkt_info_read_system_identity')return Response.json(identity);if(name==='dlkt_info_read_database_readiness')return Response.json(readiness);if(name==='dlkt_info_history_purge'){assert.equal(new Headers(init.headers).get('x-dlkt-news-history-write'),base.DLKT_INFO_NEWS_HISTORY_WRITE_KEY);return Response.json(0);}if(name==='dlkt_info_history_pending')return Response.json([]);assert.fail('unexpected RPC '+name);});
 assert.ok(['completed','disabled'].includes(result.state));
 assert.deepEqual(calls.slice(0,3),['dlkt_info_read_system_identity','dlkt_info_read_database_readiness','dlkt_info_history_purge']);
});
