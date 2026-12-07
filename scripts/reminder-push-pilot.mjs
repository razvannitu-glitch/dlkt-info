import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';

// The physical device is enrolled before the operator starts this finite, one-off scan.
export async function runPhonePilot({secret,request=fetch,now=Date.now,sleep=wait,report=()=>{}}) {
  if (typeof secret!=='string'||!/^[A-Za-z0-9_-]{43}$/u.test(secret)) throw new Error('PILOT_CREDENTIAL_REQUIRED');
  const count=6;
  const start=now();
  for (let i=0;i<count;i++) {
    const target=start+50_000*i;
    if (target>now()) await sleep(target-now());
    if (now()>=start+300_000) break;
    const response=await request('https://www.dlkt.info/api/wallet',{method:'GET',
      headers:{Authorization:'Bearer '+secret},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(16_000)});
    await response.body?.cancel();
    if (!response.ok) throw new Error('PILOT_TICK_FAILED_'+response.status);
    report(i+1,count);
  }
}
if (process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const option=process.argv[2];
  if (process.env.DLKT_INFO_RUN_PRIVATE_PUSH_PILOT!=='1'||process.env.DLKT_INFO_PUSH_PILOT_KEY!==undefined||process.argv.length!==3||option!=='--run') {
    throw new Error('PILOT_EXPLICIT_START_REQUIRED');
  }
  await runPhonePilot({secret:process.env.DLKT_INFO_PUSH_RUN_SECRET,report:(n,total)=>console.log('Private pilot request '+n+'/'+total+' completed')});
}
