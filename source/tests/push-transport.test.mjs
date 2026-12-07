import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {createPushTransport,parsePushSubscription} from '../.build/src/push/transport.js';
const makePair=()=>{const key=createECDH('prime256v1');key.generateKeys();return key;};
const server=makePair(),client=makePair();
const env={DLKT_INFO_PUSH_VAPID_PUBLIC_KEY:server.getPublicKey().toString('base64url'),
  DLKT_INFO_PUSH_VAPID_PRIVATE_KEY:Buffer.from(server.getPrivateKey('hex').padStart(64,'0'),'hex').toString('base64url'),
  DLKT_INFO_PUSH_VAPID_SUBJECT:'https://www.dlkt.info/'};
const keys={p256dh:client.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')};
const sub={endpoint:'https://web.push.apple.com/Q/example',keys};
test('approved browser providers accept canonical browser subscriptions',()=>{
  for(const endpoint of [sub.endpoint,'https://fcm.googleapis.com/fcm/send/demo',
    'https://wns2-xyz.notify.windows.com/w/?token=demo','https://updates.push.services.mozilla.com/wpush/v2/demo']){
    assert.deepEqual(parsePushSubscription({endpoint,expirationTime:null,keys}),{endpoint,keys});
  }
  for(const endpoint of ['http://web.push.apple.com/x','https://evil.example/x','https://a.notify.windows.com.evil.example/x',
    'https://web.push.apple.com:444/x','https://user@web.push.apple.com/x','https://web.push.apple.com/x#h']){
    assert.throws(()=>parsePushSubscription({...sub,endpoint}));
  }
  assert.throws(()=>parsePushSubscription({...sub,keys:{...keys,auth:'bad'}}));
  assert.equal(createPushTransport({}),null);
  assert.equal(createPushTransport({...env,DLKT_INFO_PUSH_VAPID_PUBLIC_KEY:keys.p256dh}),null);
});
test('transport creates encrypted requests, never follows redirects and preserves uncertain outcomes',async()=>{
  for(const [code,outcome] of [[201,'accepted'],[202,'accepted'],[302,'rejected'],[403,'rejected'],[404,'expired'],[410,'expired'],[429,'unknown'],[503,'unknown']]){
    let requests=0;
    const transport=createPushTransport(env,async(url,init)=>{
      requests++;
      assert.equal(url,sub.endpoint);assert.equal(init.redirect,'manual');assert.equal(init.method,'POST');
      assert.equal(init.headers.get('TTL'),'60');assert.equal(init.headers.get('Content-Encoding'),'aes128gcm');
      assert.match(init.headers.get('Authorization'),/^vapid /i);
      assert.ok(init.body.length>100);assert.equal(Buffer.from(init.body).includes(Buffer.from('0123456789abcdef0123456789abcdef')),false);
      return new Response(null,{status:code});
    });
    assert.equal(await transport.send(sub,'0123456789abcdef0123456789abcdef'),outcome);
    assert.equal(await transport.send(sub,'private content with spaces'),'rejected');assert.equal(requests,1);
  }
});
