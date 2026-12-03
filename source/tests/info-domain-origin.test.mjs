import assert from 'node:assert/strict';
import test from 'node:test';
import {Readable} from 'node:stream';
import {sameOrigin} from '../.build/src/account/http.js';
import {connectionOrigin} from '../.build/src/connections/config.js';
import {handleAccount} from '../.build/api/account.js';
import {handleConnections} from '../.build/api/connections.js';
import {handleIdentityRequest} from '../.build/api/auth.js';

const environment={NODE_ENV:'production'};
function request(host,marker,extra={}){
 const req=Readable.from([]);
 req.method='GET';req.url=marker==='connections-v1'?'/api/connections':'/api/account';
 req.headers={host,origin:'https://'+host,'x-forwarded-proto':'https','x-dlkt-info-request':marker,'sec-fetch-site':'same-origin',...extra};
 return req;
}
function response(){return {statusCode:0,headers:{},body:null,
 setHeader(key,value){this.headers[key]=value;},
 end(value){this.body=value===undefined?null:JSON.parse(value);}};}

test('INFO is the only public origin; legacy served hosts fail closed',()=>{
 assert.equal(sameOrigin(request('www.dlkt.info','account-v1'),'account-v1',environment),true);
 for(const host of ['www.dlkt.ee','info.dlkt.ee','dlkt.ee','dlkt.info']){
  assert.equal(sameOrigin(request(host,'account-v1'),'account-v1',environment),false,host);
  assert.equal(sameOrigin(request('www.dlkt.info','account-v1',{origin:'https://'+host}),'account-v1',environment),false,host);
  assert.equal(connectionOrigin({...environment,DLKT_INFO_CONNECTIONS_ORIGIN:'https://'+host},host),null,host);
 }
});

test('INFO origin support preserves marker, metadata, transport and hostname boundaries',()=>{
 for(const extra of [
  {host:'www.dlkt.info.attacker.invalid',origin:'https://www.dlkt.info.attacker.invalid'},
  {host:'attacker.invalid',origin:'https://attacker.invalid','x-forwarded-host':'www.dlkt.info'},
  {host:'dlkt.info',origin:'https://dlkt.info'},
  {host:'www.dlkt.info:444',origin:'https://www.dlkt.info:444'},
  {origin:'https://user@www.dlkt.info'},
  {origin:'https://www.dlkt.info/path'},
  {origin:'https://www.dlkt.info/?next=evil'},
  {origin:'https://www.dlkt.info/#fragment'},
  {origin:'http://www.dlkt.info','x-forwarded-proto':'http'},
  {'sec-fetch-site':'cross-site'},
  {'x-dlkt-info-request':'wallet-v1'},
  {origin:''},
 ]){
  assert.equal(sameOrigin(request('www.dlkt.info','account-v1',extra),'account-v1',environment),false,JSON.stringify(extra));
 }
 assert.equal(sameOrigin(request('www.dlkt.info','account-v1',{'x-forwarded-host':'attacker.invalid'}),'account-v1',environment),true,'forwarded host cannot override the served host');
 assert.equal(sameOrigin(request('www.dlkt.info','account-v1',{origin:'','sec-fetch-mode':'cors','sec-fetch-dest':'empty'}),'account-v1',environment),true,'same-origin browser metadata remains supported without Origin');
});

test('INFO OAuth redirect remains bound to one exact configured and served origin',()=>{
 const env={...environment,DLKT_INFO_CONNECTIONS_ORIGIN:'https://www.dlkt.info'};
 assert.equal(connectionOrigin(env,'www.dlkt.info'),'https://www.dlkt.info');
 for(const host of ['www.dlkt.ee','info.dlkt.ee','dlkt.info','www.dlkt.info.attacker.invalid','www.dlkt.info:444'])assert.equal(connectionOrigin(env,host),null,host);
 for(const origin of ['http://www.dlkt.info','https://www.dlkt.info/','https://www.dlkt.info/path','https://www.dlkt.info:443','https://www.dlkt.info:444','https://user@www.dlkt.info','https://www.dlkt.info?next=evil','https://www.dlkt.info#fragment']){
  assert.equal(connectionOrigin({...env,DLKT_INFO_CONNECTIONS_ORIGIN:origin},'www.dlkt.info'),null,origin);
 }
 assert.equal(connectionOrigin(environment,'www.dlkt.info'),null,'supporting the domain does not activate an unconfigured provider');
});

test('INFO account and Connections requests reach unchanged availability gates without external I/O',async()=>{
 let calls=0;
 const deps={environment,fetch:async()=>{calls++;throw Error('UNEXPECTED_EXTERNAL_IO');}};
 const account=response();await handleAccount(request('www.dlkt.info','account-v1'),account,deps);
 assert.equal(account.statusCode,200);assert.equal(account.body.enabled,false);
 const connections=response();await handleConnections(request('www.dlkt.info','connections-v1'),connections,deps);
 assert.equal(connections.statusCode,200);assert.ok(connections.body.providers.every(item=>item.status==='unavailable'&&item.connection===null));
 assert.equal(calls,0);
 for(const res of [account,connections])assert.equal(res.headers['Cache-Control'],'private, no-store');
});

test('foreign INFO-origin requests are rejected before identity or provider access',async()=>{
 let calls=0;
 const deps={environment,fetch:async()=>{calls++;throw Error('UNEXPECTED_EXTERNAL_IO');}};
 for(const [handler,marker]of [[handleAccount,'account-v1'],[handleConnections,'connections-v1'],[handleIdentityRequest,'identity-v1']]){
  const res=response();await handler(request('www.dlkt.info',marker,{origin:'https://www.dlkt.ee'}),res,deps);
  assert.equal(res.statusCode,403);
 }
 assert.equal(calls,0);
});

test('identity uses the same canonical host boundary before configuration or upstream work',async()=>{
 let calls=0;
 const deps={environment,fetch:async()=>{calls++;throw Error('UNEXPECTED_EXTERNAL_IO');}};
 for(const host of ['www.dlkt.ee','info.dlkt.ee','attacker.invalid','preview.example']){
  const res=response();await handleIdentityRequest(request(host,'identity-v1'),res,deps);
  assert.equal(res.statusCode,403,host);
 }
 const accepted=response();await handleIdentityRequest(request('www.dlkt.info','identity-v1'),accepted,deps);
 assert.equal(accepted.statusCode,200);assert.equal(accepted.body.enabled,false);
 const crossSite=response();await handleIdentityRequest(request('www.dlkt.info','identity-v1',{'sec-fetch-site':'cross-site'}),crossSite,deps);
 assert.equal(crossSite.statusCode,403);assert.equal(calls,0);
});
