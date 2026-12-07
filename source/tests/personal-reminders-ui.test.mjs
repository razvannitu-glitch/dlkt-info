import assert from 'node:assert/strict';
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
    assert.equal(selector,'[data-reminder-copy]');return this.all().filter(n=>n.dataset.reminderCopy);
  }
  querySelector(selector){return this.all().find(n=>n.tag===selector);}
  focus(){}
  checkValidity(){return true;}
  get valueAsNumber(){return this.value===''?NaN:Number(this.value);}
  get validity(){return {valid:true};}
  key(key){return this.all().find(n=>n.tag==='button'&&n.dataset.reminderCopy===key);}
}
function harness(t, language='en') {
  const host=new Node('section'), requests=[], checks=[];
  let identity=owner,clears=0;
  t.mock.method(globalThis,'fetch',async (url,init)=>new Promise(resolve=>requests.push({url,init,resolve})));
  const document={createElement:name=>new Node(name),hidden:false,hasFocus:()=>true};
  const window={setTimeout,clearTimeout,location:{href:'https://www.dlkt.info/wallet?lang='+language}};
  globalThis.document=document; globalThis.window=window;
  t.after(()=>{delete globalThis.document;delete globalThis.window;});
  const panel=createReminderPanel(host,async id=>{checks.push(id);if(id!==identity)throw Error('WALLET_SESSION_CHANGED');},()=>{clears++;});
  panel.show(owner,'UTC');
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
  assert.equal(agenda.all().filter(n=>n.tag==='time').length,1);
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
  assert.equal(ui.host.find('reminder-status').dataset.reminderCopy,'saved');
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
