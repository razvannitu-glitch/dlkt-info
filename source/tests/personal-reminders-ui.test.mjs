import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {editCase} from '../.build/src/personal/reminders-form.js';
import {createReminderPanel} from '../.build/src/personal/reminders-browser.js';
import {EMPTY_REMINDER_BOOK, parseReminderBook} from '../.build/src/personal/reminders.js';

const owner = '11888888-8888-4888-8888-888888888888';
const revision = '22888888-8888-4888-8888-888888888888';
const silent = '33888888-8888-4888-8888-888888888888';
const refund = '44888888-8888-4888-8888-888888888888';
const file = '55888888-8888-4888-8888-888888888888';
const seed = (id,kind,title) => ({id,kind,title,override:null,resolved:false,dueAt:'2092-01-09T12:30:00.000Z',
  actionable:false,amountCents:kind==='refund'?2000:null,allowDuringQuiet:false});
const book = parseReminderBook({...EMPTY_REMINDER_BOOK,
  rules:{...EMPTY_REMINDER_BOOK.rules,refund:{...EMPTY_REMINDER_BOOK.rules.refund,mode:'digest'},
    file:{...EMPTY_REMINDER_BOOK.rules.file,mode:'digest'}},
  cases:[seed(silent,'parking','Silent parking'),seed(refund,'refund','Private return'),seed(file,'file','Private case')],
});
const wire = (value=book) => ({version:'wallet-reminders-v1',value,revision});
const tick = () => new Promise(resolve => setImmediate(resolve));
class Node {
  constructor(tag) {this.tag=tag; this.dataset={}; this.children=[]; this.handlers=new Map(); this.attributes={};this.text='';this.value='';this.hidden=false;this.classList={add:()=>{}};}
  set textContent(v){this.text=v;this.children=[];}
  get textContent(){return this.text+this.children.map(c=>typeof c==='string'?c:c.textContent).join('');}
  get childNodes(){return this.children;}
  setAttribute(key,v){this.attributes[key]=v;}
  append(...nodes){for(const n of nodes){if(typeof n!=='string')n.parent=this;this.children.push(n);}}
  after(...nodes){const p=this.parent,pos=p.children.indexOf(this);for(const n of nodes)n.parent=p;p.children.splice(pos+1,0,...nodes);}
  replaceChildren(...nodes){this.children=[];this.text='';this.append(...nodes);}
  addEventListener(key,fn){this.handlers.set(key,[...(this.handlers.get(key)??[]),fn]);}
  click(){this.dispatch('click');}
  dispatch(key){for(const fn of this.handlers.get(key)??[])fn({preventDefault(){}});}
  reportValidity(){return true;}
  all(){return [this,...this.children.filter(c=>typeof c!=='string').flatMap(c=>c.all())];}
  find(id){return this.all().find(n=>n.id===id);}
  querySelectorAll(selector){
    if(selector==='time[datetime]')return this.all().filter(n=>n.tag==='time');
    if(selector==='[data-reminder-cents]')return this.all().filter(n=>Object.hasOwn(n.dataset,'reminderCents'));
    assert.equal(selector,'[data-reminder-copy]');return this.all().filter(n=>n.dataset.reminderCopy);
  }
  querySelector(selector){return this.all().find(n=>n.tag===selector);}
  focus(){}
  checkValidity(){return true;}
  get valueAsNumber(){return this.value===''?NaN:Number(this.value);}
  get validity(){return {valid:true};}
  key(key){return this.all().find(n=>n.tag==='button'&&n.dataset.reminderCopy===key);}
}
function harness(t, language='en', device) {
  const host=new Node('section'), requests=[], checks=[];
  let identity=owner,clears=0;
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    if(device && init.headers['X-DLKT-Info-Request']==='wallet-push-v1')return device.read(init);
    return new Promise(resolve=>requests.push({url,init,resolve}));
  });
  const document={createElement:name=>new Node(name),hidden:false,hasFocus:()=>true};
  const window={setTimeout,clearTimeout,location:{href:'https://www.dlkt.info/wallet?lang='+language}};
  globalThis.document=document; globalThis.window=window;
  if(device){window.isSecureContext=true;window.matchMedia=()=>({matches:true});}
  const panel=createReminderPanel(host,async id=>{checks.push(id);if(id!==identity)throw Error('WALLET_SESSION_CHANGED');},()=>{clears++;});
  panel.show(owner,'UTC',Boolean(device));
  t.after(()=>{panel.clear();delete globalThis.document;delete globalThis.window;});
  async function answer(index,data,status=200){
    assert.ok(requests[index], 'missing request '+index);
    requests[index].resolve(new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}}));await tick();
  }
  return {host,panel,requests,checks,answer,changeOwner(){identity='someone-else';},clears:()=>clears};
}
async function opened(ui){
  assert.equal(ui.requests.length,1);await ui.answer(0,wire());
  assert.equal(ui.requests[0].init.headers['X-DLKT-Info-Owner'],owner);
}
async function stageResolution(ui){
  const card=ui.host.all().find(n=>n.dataset.reminderId===refund);
  card.key('resolve').click();assert.equal(ui.requests.length,1);
  ui.host.key('save').click();await tick();
  assert.equal(ui.requests[1].init.method,'PUT');
  assert.equal(JSON.parse(ui.requests[1].init.body).expectedRevision,revision);
}
test('the earliest saved time including a profile-only case leads the panel and a changed digest identifies affected cases',async t=>{
  const ui=harness(t);await opened(ui);
  const agenda=ui.host.find('reminder-agenda');
  assert.match(agenda.textContent,/Silent parking/);
  assert.match(agenda.textContent,/Profile only/);
  assert.deepEqual(agenda.all().filter(n=>n.tag==='time').map(n=>n.dateTime),
    ['2092-01-09T12:15:00.000Z','2092-01-09T12:30:00.000Z']);
  assert.ok(ui.host.find('reminder-preferences').tag==='details');
  ui.host.find('reminder-edit-hours').click();
  ui.host.find('reminder-digest-at').value='17:00';
  ui.host.all().find(n=>n.tag==='form').dispatch('submit');
  assert.equal(ui.requests.length,1);
  const impacts=ui.host.all().filter(n=>n.dataset.reminderImpact);
  assert.deepEqual(impacts.map(n=>n.dataset.reminderImpact),[refund,file]);
  for(const row of impacts) assert.ok(row.all().some(n=>n.tag==='time'&&n.dateTime.endsWith('T17:00:00.000Z')));
  ui.host.key('discard').click();assert.equal(ui.host.find('reminder-digest-at').value,'17:00');
});
test('a session swap during the first reminder GET invalidates the entire wallet on 409',async t=>{
  const ui=harness(t);ui.changeOwner();
  await ui.answer(0,{error:'WALLET_OWNER_CHANGED'},409);
  assert.equal(ui.clears(),1);assert.equal(ui.host.hidden,true);assert.equal(ui.host.textContent,'');
});
for(const changed of [false,true]){
  test('409 during a reminder write verifies the owner before choosing recovery: changed='+changed,async t=>{
    const ui=harness(t);await opened(ui);await stageResolution(ui);
    if(changed)ui.changeOwner();
    await ui.answer(1,{error:changed?'WALLET_OWNER_CHANGED':'WALLET_CONFLICT'},409);
    assert.equal(ui.checks.length,2);assert.doesNotMatch(ui.host.textContent,/Private return|Private case/);
    assert.equal(ui.clears(),changed?1:0);
    if(changed){assert.equal(ui.host.hidden,true);}
    else{assert.ok(ui.host.key('retry'));assert.equal(ui.host.find('reminder-status').dataset.reminderCopy,'conflict');}
    assert.equal(ui.requests.length,2);
  });
}
test('revoked access and a stale successful GET fail closed',async t=>{
  const ui=harness(t);
  await ui.answer(0,{},403);assert.equal(ui.clears(),1);
  ui.panel.show(owner,'UTC');ui.changeOwner();
  await ui.answer(1,wire());assert.equal(ui.clears(),2);assert.equal(ui.host.textContent,'');
});

test('empty Romanian pilot puts choices before collapsed preferences and parking saves with one time and no push consent',async t=>{
  const ui=harness(t,'ro');
  await ui.answer(0,wire(EMPTY_REMINDER_BOOK));
  const body=ui.host.find('reminder-content');
  assert.equal(body.children[0].id,'reminder-start');
  assert.equal(body.find('reminder-preferences').tag,'details');
  body.find('reminder-add-parking').click();
  const form=body.find('reminder-case-form');
  const due=form.find('reminder-deadline');
  assert.equal(form.children[1].all().includes(due),true);
  assert.equal(form.find('reminder-phone').disabled,true);
  due.value='2092-01-09T17:00';
  form.dispatch('input');
  const times=form.find('reminder-live-preview').all().filter(n=>n.tag==='time');
  assert.deepEqual(times.map(time=>time.dateTime),['2092-01-09T16:45:00.000Z','2092-01-09T17:00:00.000Z']);
  form.dispatch('submit');await tick();
  assert.equal(ui.requests.length,2);
  const payload=JSON.parse(ui.requests[1].init.body).value;
  assert.equal(payload.cases[0].title,'Parcare');assert.equal('phone' in payload.cases[0],false);
  assert.equal(payload.cases[0].override,null);
  const receipt={version:'wallet-reminders-v1',revision:'66888888-8888-4888-8888-888888888888',value:payload};
  await ui.answer(1,receipt);
  await ui.answer(2,receipt);
  assert.equal(ui.host.find('reminder-status').dataset.reminderCopy,'savedProfileOnly');
});

test('the inactive device choice saves the deadline first with no consent and a real future per-case trigger',async t=>{
  const ui=harness(t,'ro');await ui.answer(0,wire(EMPTY_REMINDER_BOOK));
  t.mock.getter(navigator,'userAgent',()=> 'iPhone');
  let receipt;
  const form=editCase(EMPTY_REMINDER_BOOK,'parking',null,'Europe/Bucharest',k=>k,()=>assert.fail(),e=>{throw e;},
    (...args)=>{receipt=args;},false,true);
  assert.ok(form.find('reminder-profile').checked);assert.equal(form.find('reminder-phone').type,'radio');
  const shortcut=form.all().find(node=>node.className==='reminder-quick-times').children[1];
  shortcut.click();const due=form.find('reminder-deadline');
  assert.match(due.value,/^\d{4}-\d\d-\d\dT\d\d:\d\d$/);assert.equal(receipt,undefined);
  const phone=form.find('reminder-phone');phone.checked=true;phone.dispatch('change');
  assert.ok(form.key('saveThenEnable'));assert.equal(receipt,undefined);
  assert.match(form.textContent,/Adauga la ecranul principal/);
  assert.equal(form.find('reminder-live-preview').all().filter(n=>n.tag==='time').length,2);
  form.dispatch('submit');
  const [saved,caseId,needsSetup]=receipt;
  assert.equal(saved.cases[0].id,caseId);assert.equal(needsSetup,true);assert.equal(saved.cases[0].phone,undefined);
  assert.equal(saved.cases[0].override.mode,'alert');assert.deepEqual(saved.cases[0].override.offsetsMinutes,[-15,0]);
  assert.equal(ui.requests.length,1);
});

test('an appointment-only default with no matching appointment offers an explicit case-only deadline correction',async t=>{
  const ui=harness(t);await ui.answer(0,wire(EMPTY_REMINDER_BOOK));
  const settings={...EMPTY_REMINDER_BOOK.rules,parking:{...EMPTY_REMINDER_BOOK.rules.parking,overlapLeadMinutes:2}};
  const book=parseReminderBook({...EMPTY_REMINDER_BOOK,rules:settings,quiet:{start:'22:00',end:'07:00'}});
  let receipt;
  const form=editCase(book,'parking',null,'UTC',k=>k,()=>assert.fail('edited global rule'),e=>{throw e;},
    (...args)=>{receipt=args;},true,true,true);
  const due=form.find('reminder-deadline');due.value='2092-01-09T17:00';form.dispatch('input');
  const correction=form.find('reminder-at-deadline');assert.equal(correction.hidden,false);
  assert.equal(form.key('saveWithAlert').disabled,true);form.dispatch('submit');assert.equal(receipt,undefined);
  assert.ok(form.querySelector('details').all().includes(form.find('reminder-overlap-only')));
  correction.click();assert.equal(correction.hidden,true);assert.equal(form.key('saveWithAlert').disabled,false);
  form.dispatch('submit');
  const [saved,id,needsSetup]=receipt;
  assert.equal(saved.cases[0].id,id);assert.equal(needsSetup,false);assert.equal(saved.cases[0].phone,true);
  assert.deepEqual(saved.cases[0].override.offsetsMinutes,[0]);assert.equal(saved.cases[0].override.overlapLeadMinutes,null);
  assert.equal(saved.cases[0].busy,null);assert.deepEqual(saved.rules.parking,book.rules.parking);assert.deepEqual(saved.quiet,book.quiet);
  due.value='2092-01-09T23:00';form.dispatch('input');
  assert.equal(correction.hidden,true);assert.equal(form.key('saveWithAlert').disabled,true);
});

test('device enrollment does not opt a new case into delivery, and a saved device choice survives edits from a different device', async t=>{
  const ui=harness(t);await ui.answer(0,wire(EMPTY_REMINDER_BOOK));
  function edit(existing,active){
    let saved;
    const form=editCase(EMPTY_REMINDER_BOOK,'parking',existing,'UTC',k=>k,()=>assert.fail('unexpected review'),err=>{throw err;},v=>{saved=v;},active);
    form.find('reminder-deadline').value='2092-01-09T17:00';
    return {form,save(){form.dispatch('submit');return saved.cases[0];}};
  }
  const editOnDevice=edit(null,true);
  assert.equal(editOnDevice.form.find('reminder-phone').checked,false);
  assert.equal(editOnDevice.save().phone,undefined);
  editOnDevice.form.find('reminder-phone').checked=true;
  const enabled=editOnDevice.save();
  assert.equal(enabled.phone,true);assert.equal(enabled.override.mode,'alert');
  const editElsewhere=edit(enabled,false);
  assert.equal(editElsewhere.form.find('reminder-phone').disabled,true);
  assert.equal(editElsewhere.save().phone,true);
  const optOut=edit(enabled,true);
  optOut.form.find('reminder-phone').checked=false;
  assert.equal(optOut.save().phone,undefined);
});

function panelDevice(t, active=false) {
  const origin='https://www.dlkt.info', endpoint='https://web.push.apple.com/panel-fixture';
  const key=Buffer.concat([Buffer.from([4]),Buffer.alloc(64,19)]);
  const records=new Map(), methods=[];
  let prompts=0;
  const bind={owner,deviceId:'66999999-8888-4888-8888-888888888888',endpointHash:createHash('sha256').update(endpoint).digest('hex')};
  if(active)records.set('dlkt.reminder.device.v1',JSON.stringify(bind));
  const registration={scope:origin+'/wallet',active:{scriptURL:origin+'/dlkt-notification-worker.js'},
    pushManager:{getSubscription:async()=>({endpoint,options:{applicationServerKey:Uint8Array.from(key).buffer}})}};
  function install(name,value){
    const previous=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(previous)Object.defineProperty(globalThis,name,previous);else delete globalThis[name];});
  }
  install('location',new URL(origin+'/wallet'));
  install('navigator',{userAgent:'Chrome',platform:'Linux',languages:['en'],serviceWorker:{getRegistration:async()=>active?registration:null}});
  install('localStorage',{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)});
  install('Notification',{permission:active?'granted':'default',async requestPermission(){prompts++;return 'default';}});
  install('PushManager',class {});
  install('ServiceWorkerRegistration',class {showNotification(){}});
  return {
    methods,prompts:()=>prompts,
    read(init){
      assert.equal(init.headers['X-DLKT-Info-Owner'],owner);
      methods.push(init.method);
      assert.equal(init.method,'GET','Viewing a reminder must not write a device subscription');
      return Response.json({version:'wallet-push-v1',available:true,publicKey:key.toString('base64url'),enabled:active});
    },
  };
}

async function waitForPanel(check) {
  const deadline=performance.now()+3000;
  while(!check()){
    if(performance.now()>=deadline)assert.fail('Expected reminder panel state did not appear');
    await new Promise(resolve=>setTimeout(resolve,5));
  }
}

test('a device request saves the deadline before setup; dismissing permission or changing language makes no extra case write',async t=>{
  const device=panelDevice(t), ui=harness(t,'ro',device);
  await ui.answer(0,wire(EMPTY_REMINDER_BOOK));
  ui.host.find('reminder-add-parking').click();
  const form=ui.host.find('reminder-case-form');
  form.find('reminder-deadline').value='2092-01-09T17:00';
  const phone=form.find('reminder-phone');phone.checked=true;phone.dispatch('change');
  form.dispatch('submit');await tick();
  assert.equal(device.prompts(),0);
  assert.equal(ui.requests.length,2);
  const value=JSON.parse(ui.requests[1].init.body).value;
  assert.equal(value.cases.length,1);assert.equal(value.cases[0].phone,undefined);
  const receipt={version:'wallet-reminders-v1',revision:'66888888-8888-4888-8888-888888888888',value};
  await ui.answer(1,receipt);
  assert.equal(ui.host.find('reminder-status').dataset.reminderCopy,'saving');
  assert.equal(ui.host.find('reminder-setup'),undefined);
  await ui.answer(2,receipt);
  const setup=ui.host.find('reminder-setup');
  assert.ok(setup);
  assert.equal(ui.host.find('reminder-status').dataset.reminderCopy,'savedProfileOnly');
  assert.equal(setup.all().find(n=>n.tag==='time').dateTime,value.cases[0].dueAt);
  const enable=setup.find('reminder-device-push');
  assert.equal(enable.hidden,false);enable.click();
  await waitForPanel(()=>device.prompts()===1 && !enable.disabled);
  window.location.href='https://www.dlkt.info/wallet?lang=fr';ui.panel.refreshLanguage();
  assert.ok(ui.host.find('reminder-setup'));
  assert.equal(ui.host.find('reminder-status').textContent,'Enregistré uniquement dans votre profil.');
  assert.deepEqual(ui.requests.map(req=>req.init.method),['GET','PUT','GET']);
  assert.ok(device.methods.every(m=>m==='GET'));
});

test('a returning user can resume an exact saved case even when its original rule produces no occurrence',async t=>{
  const device=panelDevice(t,true), ui=harness(t,'en',device);
  const item=seed(silent,'parking','Garage expires');
  const value=parseReminderBook({...EMPTY_REMINDER_BOOK,
    rules:{...EMPTY_REMINDER_BOOK.rules,parking:{...EMPTY_REMINDER_BOOK.rules.parking,overlapLeadMinutes:2}},cases:[item]});
  await ui.answer(0,wire(value));
  await waitForPanel(()=>ui.host.textContent.includes('Notifications are on for this device.'));
  const first=ui.host.find('reminder-content').children[0];
  const resume=first.all().find(n=>n.dataset.resumeReminder===silent);
  assert.ok(resume);assert.equal(first.all().find(n=>n.tag==='time').dateTime,item.dueAt);
  resume.click();
  assert.ok(ui.host.find('reminder-case-form'));
  assert.equal(ui.host.find('reminder-deadline').value,'2092-01-09T12:30');
  assert.equal(ui.requests.length,1);
  assert.equal(device.prompts(),0);
});

test('an active device receives an effective-time receipt only after the same case is read back',async t=>{
  const device=panelDevice(t,true),ui=harness(t,'en',device);
  const value=parseReminderBook({...EMPTY_REMINDER_BOOK,cases:[seed(silent,'parking','Expires')]});
  await ui.answer(0,wire(value));
  await waitForPanel(()=>ui.host.textContent.includes('Notifications are on for this device.'));
  ui.host.find('reminder-agenda').key('resumeAlert').click();await tick();
  const saved=JSON.parse(ui.requests[1].init.body).value;
  assert.deepEqual(saved.cases.map(c=>[c.id,c.phone]),[[silent,true]]);
  const receipt={version:'wallet-reminders-v1',revision:'66888888-8888-4888-8888-888888888888',value:saved};
  await ui.answer(1,receipt);
  assert.equal(ui.host.find('reminder-status').dataset.reminderCopy,'saving');
  await ui.answer(2,receipt);
  const status=ui.host.find('reminder-status');
  assert.ok(status.all().some(n=>n.dataset.reminderCopy==='savedDeviceAlert'));
  assert.equal(status.all().find(n=>n.tag==='time').dateTime,'2092-01-09T12:15:00.000Z');
  assert.deepEqual(ui.requests.map(req=>req.init.method),['GET','PUT','GET']);
});

for(const suppression of ['quiet','refund threshold']){
  test('device alert confirmation respects '+suppression,async t=>{
    const device=panelDevice(t,true),ui=harness(t,'en',device);
    const item=seed(refund,'refund','Pending refund');
    const value=parseReminderBook({...EMPTY_REMINDER_BOOK,
      quiet:suppression==='quiet'?{start:'11:00',end:'14:00'}:null,
      rules:{...EMPTY_REMINDER_BOOK.rules,refund:{...EMPTY_REMINDER_BOOK.rules.refund,mode:'alert',
        minRefundCents:suppression==='refund threshold'?3000:null}},cases:[item]});
    await ui.answer(0,wire(value));
    await waitForPanel(()=>ui.host.textContent.includes('Notifications are on for this device.'));
    ui.host.all().find(n=>n.dataset.resumeReminder===refund).click();await tick();
    assert.ok(ui.host.find('reminder-case-form'));
    assert.ok(!ui.host.find('reminder-status').all().some(n=>n.dataset.reminderCopy==='savedDeviceAlert'));
    assert.deepEqual(ui.requests.map(r=>r.init.method),['GET']);
  });
}


test('the visible parking timing selector previews both requested times and only updates this case',async t=>{
  const ui=harness(t);await ui.answer(0,wire(EMPTY_REMINDER_BOOK));
  const savedBook=parseReminderBook({...EMPTY_REMINDER_BOOK,quiet:{start:'22:00',end:'06:00'},
    rules:{...EMPTY_REMINDER_BOOK.rules,parking:{...EMPTY_REMINDER_BOOK.rules.parking,offsetsMinutes:[0],overlapLeadMinutes:7}}});
  const item={...seed(silent,'parking','Existing parking'),busy:{startAt:'2092-01-09T12:00:00.000Z',endAt:'2092-01-09T14:00:00.000Z'}};
  let receipt;
  const form=editCase(savedBook,'parking',item,'UTC',k=>k,()=>assert.fail('changed global settings'),e=>{throw e;},value=>{receipt=value;},true);
  const when=form.find('reminder-when'),details=form.querySelector('details');
  assert.ok(when && !details.all().includes(when));
  assert.equal(when.value,'keepTiming');
  when.value='lead15AndDue';when.dispatch('change');form.dispatch('change');
  const times=form.find('reminder-live-preview').all().filter(n=>n.tag==='time').map(n=>n.dateTime);
  assert.deepEqual(times,['2092-01-09T12:15:00.000Z','2092-01-09T12:30:00.000Z']);
  assert.equal(receipt,undefined);
  form.dispatch('submit');
  const saved=receipt.cases[0];
  assert.deepEqual(saved.override.offsetsMinutes,[-15,0]);
  assert.equal(saved.override.overlapLeadMinutes,null);
  assert.equal(saved.override.mode,'profile');
  assert.equal(saved.phone,undefined);
  assert.deepEqual(saved.busy,item.busy);
  assert.deepEqual(receipt.rules,savedBook.rules);
  assert.deepEqual(receipt.quiet,savedBook.quiet);
  assert.deepEqual(ui.requests.map(r=>r.init.method),['GET']);
});

test('changing a visible refund timing keeps the monetary threshold and digest, and restoring timing preserves the original custom rule',async t=>{
  const ui=harness(t);await ui.answer(0,wire(EMPTY_REMINDER_BOOK));
  const rule={...EMPTY_REMINDER_BOOK.rules.refund,mode:'digest',offsetsMinutes:[-35,5],minRefundCents:3500};
  const item={...seed(refund,'refund','Return postage'),amountCents:5000,override:rule};
  const original=parseReminderBook({...EMPTY_REMINDER_BOOK,cases:[item]});
  let receipt;
  const form=editCase(original,'refund',original.cases[0],'UTC',k=>k,()=>assert.fail(),e=>{throw e;},value=>{receipt=value;},true);
  const when=form.find('reminder-when'),title=form.find('reminder-title');
  const topLevel=child=>form.children.findIndex(w=>w.all().includes(child));
  assert.ok(topLevel(title)<topLevel(form.find('reminder-deadline')));
  assert.equal(title.required===true,false);
  assert.ok(!form.querySelector('details').all().includes(title));
  assert.equal(when.value,'keepTiming');
  assert.ok(!when.children.some(o=>o.value==='lead15AndDue'));
  when.value='leadDay';when.dispatch('change');form.dispatch('change');
  form.dispatch('submit');
  const changed=receipt.cases[0];
  assert.deepEqual(changed.override,{...original.cases[0].override,offsetsMinutes:[-1440]});
  assert.equal(changed.phone,undefined);
  when.value='keepTiming';when.dispatch('change');form.dispatch('change');
  title.value='Refund for postage';form.dispatch('input');form.dispatch('submit');
  assert.deepEqual(receipt.cases[0],{...original.cases[0],title:'Refund for postage'});
  assert.deepEqual(receipt.rules,original.rules);
});

test('an overdue refund and file remain actionable in order, with no closed, expired parking or duplicate entries',async t=>{
  const ui=harness(t,'ro');
  const hoursFromNow=hours=>new Date(Date.now()+hours*3_600_000).toISOString();
  const earlier={...seed(refund,'refund','Retur intarziat'),dueAt:hoursFromNow(-4),amountCents:2050};
  const recent={...seed(file,'file','Termen depasit'),dueAt:hoursFromNow(-1)};
  const expired={...seed(silent,'parking','Parcare expirata'),dueAt:hoursFromNow(-0.25)};
  const closed={...seed('66888888-8888-4888-8888-888888888888','refund','Rambursare primita'),dueAt:hoursFromNow(-2),resolved:true,amountCents:null};
  const oldest={...seed('77888888-8888-4888-8888-888888888888','file','Dosar mai vechi'),dueAt:hoursFromNow(-7)};
  const future={...seed('88888888-8888-4888-8888-888888888888','file','Dosar viitor'),dueAt:hoursFromNow(1),
    override:{...EMPTY_REMINDER_BOOK.rules.file,actionableOnly:true}};
  const withNext={...seed('99888888-8888-4888-8888-888888888888','parking','Garaj'),dueAt:hoursFromNow(3)};
  const value=parseReminderBook({...EMPTY_REMINDER_BOOK,cases:[closed,oldest,earlier,future,expired,withNext,recent]});
  await ui.answer(0,wire(value));
  const entries=ui.host.find('reminder-overdue').all().filter(n=>n.dataset.followupId);
  assert.deepEqual(entries.map(n=>n.dataset.followupId),[recent.id,earlier.id]);
  assert.ok(entries[0].textContent.includes(recent.title));
  assert.ok(entries[1].textContent.includes(earlier.title));
  const next=ui.host.find('reminder-next-deadline'),agenda=ui.host.find('reminder-agenda');
  assert.ok(next.textContent.includes(future.title) && !next.textContent.includes(withNext.title));
  assert.equal(next.parent,agenda.parent);
  assert.ok(next.parent.children.indexOf(next)<next.parent.children.indexOf(agenda));
  const all=ui.host.find('reminder-cases').all().filter(n=>n.dataset.reminderId);
  assert.equal(all.length,value.cases.length);
  assert.equal(new Set(all.map(n=>n.dataset.reminderId)).size,value.cases.length);
  assert.equal(all.at(-1).dataset.reminderId,closed.id);
  const visibleAmount=entries[1].querySelectorAll('[data-reminder-cents]')[0];
  assert.ok(visibleAmount);
  assert.equal(Number(visibleAmount.dataset.reminderCents),2050);
  assert.equal(all.at(-1).querySelectorAll('[data-reminder-cents]').length,0);
  const currency=locale=>new Intl.NumberFormat(locale,{style:'currency',currency:'EUR'}).format(20.5);
  assert.equal(visibleAmount.textContent,currency('ro'));
  window.location.href='https://www.dlkt.info/wallet?lang=en';ui.panel.refreshLanguage();
  assert.equal(visibleAmount.textContent,currency('en'));
  entries[1].key('refundReceived').click();await tick();
  assert.deepEqual(ui.requests.map(req=>req.init.method),['GET','PUT']);
  assert.equal(ui.host.find('reminder-status').key('reopen'),undefined);
  const update=JSON.parse(ui.requests[1].init.body),updated=update.value;
  assert.equal(update.expectedRevision,revision);
  assert.deepEqual(updated.cases.map(c=>c.resolved),value.cases.map(c=>c.id===earlier.id||c.resolved));
  const receipt={version:'wallet-reminders-v1',revision:'66888888-8888-4888-8888-888888888888',value:updated};
  await ui.answer(1,receipt);
  assert.equal(ui.host.find('reminder-status').dataset.reminderCopy,'saving');
  await ui.answer(2,receipt);
  assert.deepEqual(ui.host.find('reminder-overdue').all().filter(n=>n.dataset.followupId).map(n=>n.dataset.followupId),[recent.id,oldest.id]);
  ui.host.find('reminder-status').key('reopen').click();await tick();
  assert.deepEqual(ui.requests.map(req=>req.init.method),['GET','PUT','GET','PUT']);
  const undo=JSON.parse(ui.requests[3].init.body);
  assert.equal(undo.expectedRevision,receipt.revision);
  assert.deepEqual(undo.value,value);
  const reopened={...receipt,value,revision:'77999999-8888-4888-8888-888888888888'};
  await ui.answer(3,reopened);await ui.answer(4,reopened);
  assert.deepEqual(ui.host.find('reminder-overdue').all().filter(n=>n.dataset.followupId).map(n=>n.dataset.followupId),[recent.id,earlier.id]);
});

test('an unresolved refund with a future follow-up after its deadline is shown once above the saved list',async t=>{
  const ui=harness(t);
  const dueAt=new Date(Date.now()-60*60_000).toISOString();
  const value=parseReminderBook({...EMPTY_REMINDER_BOOK,cases:[{...seed(refund,'refund','Overdue return'),
    dueAt,override:{...EMPTY_REMINDER_BOOK.rules.refund,offsetsMinutes:[120]}}]});
  await ui.answer(0,wire(value));
  const agenda=ui.host.find('reminder-agenda');
  assert.ok(agenda.textContent.includes('Overdue return'));
  assert.deepEqual(agenda.all().filter(n=>n.tag==='time').map(n=>n.dateTime),
    [new Date(Date.parse(dueAt)+120*60_000).toISOString(),dueAt]);
  assert.equal(ui.host.find('reminder-overdue')?.all().some(n=>n.dataset.followupId===refund)??false,false);
});


test('a deadline becomes a follow-up while the panel stays open, without extra requests or interrupting an open editor',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:new Date('2027-04-15T09:00:00Z')});
  const ui=harness(t);
  const first={...seed(refund,'refund','Expected return'),dueAt:'2027-04-15T09:01:00.000Z'};
  const second={...seed(file,'file','Permit'),dueAt:'2027-04-15T09:02:00.000Z'};
  const value=parseReminderBook({...EMPTY_REMINDER_BOOK,cases:[second,first]});
  await ui.answer(0,wire(value));
  const agenda=ui.host.find('reminder-agenda');
  assert.ok(agenda.textContent.includes(first.title));
  assert.deepEqual(agenda.all().filter(n=>n.tag==='time').map(n=>n.dateTime),[first.dueAt]);
  assert.equal(ui.host.find('reminder-overdue'),undefined);
  t.mock.timers.tick(60_001);
  const overdue=ui.host.find('reminder-overdue');
  assert.ok(overdue.textContent.includes(first.title));
  assert.ok(ui.host.find('reminder-agenda').textContent.includes(second.title));
  ui.host.find('reminder-add-file').click();
  const form=ui.host.find('reminder-case-form');
  form.find('reminder-title').value='Draft without a submit';
  t.mock.timers.tick(600_000);
  assert.equal(ui.host.find('reminder-case-form'),form);
  assert.equal(form.find('reminder-title').value,'Draft without a submit');
  assert.deepEqual(ui.requests.map(req=>req.init.method),['GET']);
});


test('a conflicting readback on one-tap completion never offers to reopen an unconfirmed change',async t=>{
  const ui=harness(t);
  const overdue={...seed(refund,'refund','Overdue refund'),dueAt:new Date(Date.now()-86_400_000).toISOString()};
  const value=parseReminderBook({...EMPTY_REMINDER_BOOK,cases:[overdue]});
  await ui.answer(0,wire(value));
  ui.host.find('reminder-overdue').key('refundReceived').click();await tick();
  const saved=JSON.parse(ui.requests[1].init.body);
  assert.equal(saved.expectedRevision,revision);
  assert.equal(saved.value.cases[0].resolved,true);
  const receipt={version:'wallet-reminders-v1',revision:'66888888-8888-4888-8888-888888888888',value:saved.value};
  await ui.answer(1,receipt);
  assert.equal(ui.host.find('reminder-status').key('reopen'),undefined);
  await ui.answer(2,wire(value));
  assert.equal(ui.host.find('reminder-status').dataset.reminderCopy,'conflict');
  assert.equal(ui.host.find('reminder-status').key('reopen'),undefined);
  assert.ok(ui.host.key('retry'));assert.deepEqual(ui.requests.map(req=>req.init.method),['GET','PUT','GET']);
});
