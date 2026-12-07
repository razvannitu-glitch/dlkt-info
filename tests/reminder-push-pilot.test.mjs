import test from 'node:test';
import assert from 'node:assert/strict';
import {runPhonePilot} from '../scripts/reminder-push-pilot.mjs';
test('six post-consent scans are bounded, destination-fixed and never retry',async()=>{
  let t=0;const calls=[];
  const opts={secret:'r'.repeat(43),now:()=>t,sleep:async ms=>{t+=ms;},request:async(url,init)=>{
    assert.equal(url,'https://www.dlkt.info/api/wallet');assert.equal(init.method,'GET');assert.equal(init.redirect,'error');calls.push(t);
    return new Response('{}');}};
  await runPhonePilot(opts);assert.deepEqual(calls,[0,50_000,100_000,150_000,200_000,250_000]);
  let n=0;await assert.rejects(runPhonePilot({...opts,request:async()=>{n++;return new Response(null,{status:503});}}),/PILOT_TICK_FAILED_503/);assert.equal(n,1);
  await assert.rejects(runPhonePilot({...opts,secret:'short'}),/PILOT_CREDENTIAL_REQUIRED/);
});
