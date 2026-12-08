import test from 'node:test';
import assert from 'node:assert/strict';
import {clearPhonePushOnSignOut, mountPushControls} from '../.build/src/personal/reminders-push.js';
import {devicePushCopy,devicePilotCopy,notificationLocale} from '../.build/src/personal/reminders-push-copy.js';
import {LOCALES} from '../.build/src/i18n/catalog.js';

const owner='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const origin='https://www.dlkt.info',path='/wallet';
const publicKey=Buffer.concat([Buffer.from([4]), Buffer.alloc(64,18)]).toString('base64url');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(check) {
  // Enrollment uses Web Crypto on the thread pool; event-loop turns do not bound its completion.
  const deadline = performance.now() + 3000;
  while (!check()) {
    if (performance.now() >= deadline) assert.fail('Device operation did not reach its expected state');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}
class Element {
  children=[]; handlers={}; textContent=''; hidden=false; disabled=false;
  setAttribute(){} replaceChildren(...children){this.children=children;}
  addEventListener(type,fn){this.handlers[type]=fn;} click(){assert.equal(this.disabled,false);this.handlers.click();}
}
function setup(t,{apple=false,standalone=true,available=true,permission='default'}={}) {
  const records=new Map(), requests=[], checks=[], subscriptions=[], apps=[], buttons=[];
  let grant, reg=null, sub=null, confirmed=false,user=owner,ended=false,failDelete=false;
  function replace(name,value) {
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];});
  }
  const notification={permission,requestPermission:()=>new Promise(resolve=>{grant=value=>{notification.permission=value;resolve(value);};})};
  const sw={
    getRegistration:async()=>reg,
    register:async (url,options)=>{
      assert.deepEqual([url,options],['/dlkt-notification-worker.js',{scope:path,type:'module',updateViaCache:'none'}]);
      apps.push(url);
      reg={scope:origin+path,active:{scriptURL:origin+url},pushManager:{
        getSubscription:async()=>sub,
        subscribe:async options=>{
          assert.equal(options.userVisibleOnly,true);
          sub={endpoint:'https://web.push.apple.com/test',options:{applicationServerKey:options.applicationServerKey.buffer},
            toJSON:()=>({expirationTime:null,keys:{p256dh:'fixture-sub-key',auth:'fixture-auth'}}),
            unsubscribe:async()=>{sub=null;return true;}};
          subscriptions.push(sub);return sub;
        },
      }};
      return reg;
    },
  };
  replace('document',{createElement:()=>new Element()});
  replace('location',new URL(origin+path));
  replace('window',{location:new URL(origin+path+'?lang=ro'),isSecureContext:true,matchMedia:()=>({matches:standalone})});
  replace('navigator',{userAgent:apple?'iPhone':'Linux',platform:'Linux',maxTouchPoints:1,language:'ro',languages:['ro'],serviceWorker:sw});
  replace('localStorage',{getItem:key=>records.get(key)??null,setItem:(key,v)=>records.set(key,v),removeItem:key=>records.delete(key)});
  replace('PushManager',class {});
  replace('ServiceWorkerRegistration',class {showNotification(){}});
  replace('Notification',notification);
  replace('fetch',async(path,init)=>{
    assert.equal(path,'/api/wallet');assert.equal(init.headers['X-DLKT-Info-Owner'],user);
    assert.equal(init.headers['X-DLKT-Info-Request'],'wallet-push-v1');assert.equal(init.redirect,'error');assert.equal(init.credentials,'same-origin');
    requests.push(init);
    if(init.method==='PUT'){const data=JSON.parse(init.body);assert.equal(typeof data.timezone,'string');assert.equal(data.deviceId,init.headers['X-DLKT-Push-Device']);assert.deepEqual(data.subscription,{endpoint:sub.endpoint,keys:{p256dh:'fixture-sub-key',auth:'fixture-auth'}});confirmed=true;}
    if(init.method==='DELETE'&&failDelete)return new Response(null,{status:503});
    if(init.method==='DELETE'){assert.equal(JSON.parse(init.body).deviceId,init.headers['X-DLKT-Push-Device']);confirmed=false;}
    return Response.json(ended&&init.method==='GET'
      ? {version:'wallet-push-v1',available:false,publicKey:null,enabled:false,ended:true}
      : {version:'wallet-push-v1',available,publicKey:available?publicKey:null,enabled:confirmed});
  });
  function mount(advertised=true) {const host=new Element(),states=[];const control=mountPushControls(host,owner,async id=>{checks.push(id);if(id!==user)throw Error('changed');},active=>states.push(active),advertised);t.after(()=>control.clear());
    buttons.push(host);return{host,control,states,button:()=>host.children[1],text:()=>host.children[0].textContent};}
  return{mount,requests,checks,subscriptions,apps,records,grant:v=>grant(v),prompted:()=>typeof grant==='function',
    setOwner:value=>{user=value;},end:()=>{ended=true;available=false;},available:value=>{available=value;},failDelete:value=>{failDelete=value;},serverEnabled:()=>confirmed,sub:()=>sub};
}
test('device copy covers the 30 shipped languages; localized lock screen message contains no case data',()=>{
  assert.deepEqual(Object.keys(devicePushCopy).sort(),LOCALES.map(l=>l.code).sort());
  assert.deepEqual(Object.keys(devicePilotCopy).sort(),LOCALES.map(l=>l.code).sort());
  for(const row of Object.values(devicePilotCopy)) assert.ok(row.length===4&&row.every(v=>v.trim().length>0));
  for(const row of Object.values(devicePushCopy))assert.ok(row.length===8&&row.every(value=>typeof value==='string'&&value.trim().length>0));
  assert.deepEqual(['ro-RO','zh-TW','zh-CN','tl-PH','fr-FR',''].map(notificationLocale),['ro','zh-Hant','zh-Hans','fil','fr','en']);
});
test('Safari tab offers home screen instructions, without subscription, native prompt or network traffic',async t=>{
  const app=setup(t,{apple:true,standalone:false});const ui=app.mount();await tick();
  assert.match(ui.text(),/Adauga la ecranul principal/);assert.ok(ui.button().hidden);assert.equal(app.requests.length,0);assert.ok(!app.prompted());
});
test('permission is requested on a real click; consent survives blur/remount; only server-confirmed devices can be enabled or revoked',async t=>{
  const app=setup(t);const first=app.mount();await until(()=>!first.host.hidden);
  assert.equal(app.requests.length,1);assert.equal(app.apps.length,0);assert.equal(app.prompted(),false);
  first.button().click();assert.equal(app.prompted(),true);first.control.clear();
  const second=app.mount();app.grant('granted');await until(()=>second.states.includes(true));
  assert.equal(app.checks.length,2);assert.deepEqual(app.requests.map(r=>r.method),['GET','PUT','GET']);
  assert.equal(app.subscriptions.length,1);assert.match(second.text(),/active/);
  assert.equal([...app.records.values()].some(value=>value.includes(app.sub().endpoint)),false);
  second.button().click();await until(()=>!second.button().disabled&&second.states.at(-1)===false);
  assert.equal(app.sub(),null);assert.equal(app.serverEnabled(),false);assert.equal(app.records.size,0);
});
test('dismissing permission leaves the saved setup retryable; context never triggers permission or offers accidental removal',async t=>{
  const app=setup(t);const ui=app.mount();await until(()=>!ui.host.hidden);
  const control=ui.button();ui.control.setCaseSetup(true);
  assert.equal(app.prompted(),false);assert.equal(ui.button(),control);
  control.click();app.grant('default');await until(()=>!control.disabled && ui.text()===devicePilotCopy.ro[3]);
  assert.equal(control.hidden,false);assert.equal(app.subscriptions.length,0);assert.equal(app.serverEnabled(),false);
  control.click();app.grant('granted');await until(()=>ui.states.at(-1)===true && !control.disabled);
  assert.equal(control.hidden,true);assert.equal(ui.button(),control);
  control.click();assert.equal(app.requests.some(req=>req.method==='DELETE'),false);
  ui.control.setCaseSetup(false);assert.equal(control.hidden,false);
});

test('changed owner while the OS consent prompt is open cannot subscribe or write',async t=>{
  const app=setup(t);const ui=app.mount();await until(()=>!ui.host.hidden);
  ui.button().click();ui.control.clear();app.setOwner(other);app.grant('granted');await tick();await tick();
  assert.deepEqual(app.requests.map(r=>r.method),['GET']);assert.equal(app.apps.length,0);assert.equal(app.subscriptions.length,0);
});
test('OS denial leaves only manual settings guidance and no device subscription',async t=>{
  const app=setup(t);const ui=app.mount();await until(()=>!ui.host.hidden);
  ui.button().click();app.grant('denied');await until(()=>ui.text().includes('setarile'));
  assert.ok(ui.button().hidden);assert.equal(app.subscriptions.length,0);assert.equal(app.records.size,0);
});
test('unavailable sender never asks for permission and sign-out revokes only this device',async t=>{
  const unavailable=setup(t,{available:false});const ui=unavailable.mount();await until(()=>!ui.host.hidden);
  assert.ok(ui.button().hidden);assert.match(ui.text(),/indisponibile/);
  await clearPhonePushOnSignOut(owner);assert.equal(unavailable.requests.length,1);assert.ok(!unavailable.prompted());
});
test('a signed-in device can sign out and revoke the browser subscription and the server registration',async t=>{
  const app=setup(t,{permission:'granted'});const ui=app.mount();await until(()=>!ui.host.hidden);
  ui.button().click();await until(()=>ui.states.includes(true));
  await clearPhonePushOnSignOut(other);assert.ok(app.sub());
  await clearPhonePushOnSignOut(owner);assert.equal(app.sub(),null);assert.equal(app.serverEnabled(),false);
  assert.equal(app.requests.at(-1).method,'DELETE');assert.equal(app.records.size,0);
});

test('in the signed-in panel a terminal response cleans up only the known device and reports the end of the short pilot',async t=>{
  const app=setup(t,{permission:'granted'});const first=app.mount();await until(()=>!first.host.hidden);
  assert.match(first.text(),/cel mult 5 minute/); first.button().click();await until(()=>first.states.includes(true));first.control.clear();
  app.end();const second=app.mount(false);await until(()=>second.text().includes('s-a incheiat'));
  assert.equal(app.sub(),null);assert.equal(app.serverEnabled(),false);assert.equal(app.records.size,0);
  assert.deepEqual(app.requests.slice(-2).map(r=>r.method),['GET','DELETE']);assert.equal(second.states.includes(true),false);
});
test('temporarily unavailable sender preserves native consent and permits explicit local removal even when server cleanup fails',async t=>{
  const app=setup(t,{permission:'granted'});const first=app.mount();await until(()=>!first.host.hidden);
  first.button().click();await until(()=>first.states.includes(true));first.control.clear();
  app.available(false);app.failDelete(true);const second=app.mount(false);await until(()=>second.text().includes('indisponibile'));
  assert.ok(app.sub());assert.equal(app.requests.at(-1).method,'GET');assert.equal(second.button().hidden,false);
  second.button().click();await until(()=>second.text().includes('asteapta confirmarea'));
  assert.equal(app.sub(),null);assert.equal(app.records.size,1);assert.equal(app.serverEnabled(),true);
  second.control.clear();app.failDelete(false);const third=app.mount(false);await until(()=>third.text().includes('asteapta confirmarea'));
  third.button().click();await until(()=>app.records.size===0&&!third.button().disabled);
  assert.equal(app.serverEnabled(),false);assert.equal(app.sub(),null);assert.equal([...app.requests].filter(r=>r.method==='PUT').length,1);
});
test('one expiry check after a foreground enrollment settles status without requesting permission or enrolling again',async t=>{
  const app=setup(t,{permission:'granted'});let fire;const nativeTimer=globalThis.setTimeout;
  t.mock.method(globalThis,'setTimeout',(fn,ms,...rest)=>{if(ms===300_000){assert.equal(fire,undefined);fire=fn;return 1;}return nativeTimer(fn,ms,...rest);});
  const ui=app.mount();await until(()=>!ui.host.hidden);ui.button().click();await until(()=>ui.states.includes(true));
  app.end();fire();await until(()=>ui.text().includes('s-a incheiat'));assert.equal(app.sub(),null);
  assert.deepEqual(app.requests.map(r=>r.method),['GET','PUT','GET','GET','DELETE']);
});
