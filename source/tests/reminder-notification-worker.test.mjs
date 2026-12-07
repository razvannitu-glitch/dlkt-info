import test from 'node:test';
import assert from 'node:assert/strict';

test('worker shows a localized generic notification for valid payload and opens only the wallet',async t=>{
  const handlers=new Map(),notices=[],windows=[],opened=[];
  for(const [key,value] of Object.entries({
    addEventListener:(name,fn)=>handlers.set(name,fn),
    navigator:{language:'ro-RO'},location:{origin:'https://www.dlkt.info'},
    registration:{showNotification:async(title,options)=>notices.push({title,options})},
    clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)},
  })) {
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});t.after(()=>{if(before)Object.defineProperty(globalThis,key,before);else delete globalThis[key];});
  }
  await import('../.build/src/personal/notification-worker.js');
  assert.deepEqual([...handlers.keys()],['push','notificationclick']);
  const payload={version:'wallet-push-v1',tag:'a'.repeat(32)};
  let pending;
  const dispatch=data=>handlers.get('push')({data:{json:()=>data},waitUntil:p=>{pending=p;}});
  for(const invalid of [null,{}, {...payload,tag:'https://other.example'}, {...payload,title:'private details'}, {...payload,url:'https://other.example'}])dispatch(invalid);
  assert.equal(notices.length,0);
  dispatch(payload);await pending;
  assert.deepEqual(notices,[{title:'DLKT INFO',options:{body:'Ai ceva de urmarit. Deschide Info Wallet.',lang:'ro',icon:'/kate-head.png',tag:payload.tag}}]);
  let focus=0,close=0;
  const click=()=>handlers.get('notificationclick')({notification:{data:{url:'https://other.example'},close:()=>{close++;}},waitUntil:p=>{pending=p;}});
  windows.push({url:'https://other.example/wallet',focus:()=>{throw Error('external');}});
  click();await pending;assert.deepEqual(opened,['https://www.dlkt.info/wallet']);
  windows.push({url:'https://www.dlkt.info/wallet',focus:()=>{focus++;}});
  click();await pending;assert.equal(focus,1);assert.equal(close,2);assert.equal(opened.length,1);
});
