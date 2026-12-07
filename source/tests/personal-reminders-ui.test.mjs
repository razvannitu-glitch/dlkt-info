import assert from 'node:assert/strict';
import test from 'node:test';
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
  constructor(tag) {this.tag=tag; this.dataset={}; this.children=[]; this.handlers=new Map(); this.attributes={};this.text='';this.value='';this.hidden=false;}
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
  querySelectorAll(selector){assert.equal(selector,'[data-reminder-copy]');return this.all().filter(n=>n.dataset.reminderCopy);}
  key(key){return this.all().find(n=>n.tag==='button'&&n.dataset.reminderCopy===key);}
}
function harness(t) {
  const host=new Node('section'), requests=[], checks=[];
  let identity=owner,clears=0;
  t.mock.method(globalThis,'fetch',async (url,init)=>new Promise(resolve=>requests.push({url,init,resolve})));
  const document={createElement:name=>new Node(name),hidden:false,hasFocus:()=>true};
  const window={setTimeout,clearTimeout,location:{href:'https://www.dlkt.info/wallet?lang=en'}};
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
  assert.equal(ui.requests.length,0);ui.host.find('reminder-toggle').click();await ui.answer(0,wire());
  assert.equal(ui.requests[0].init.headers['X-DLKT-Info-Owner'],owner);
}
async function stageResolution(ui){
  const card=ui.host.all().find(n=>n.dataset.reminderId===refund);
  card.key('resolve').click();assert.equal(ui.requests.length,1);
  ui.host.key('save').click();await tick();
  assert.equal(ui.requests[1].init.method,'PUT');
  assert.equal(JSON.parse(ui.requests[1].init.body).expectedRevision,revision);
}
test('saved reminders load on demand, group a digest, and show the impacted cases before changing its time',async t=>{
  const ui=harness(t);await opened(ui);
  const agenda=ui.host.find('reminder-agenda');
  assert.equal(agenda.all().filter(n=>n.tag==='li').length,1);
  assert.match(agenda.textContent,/Private return.*Private case/);
  assert.doesNotMatch(agenda.textContent,/Silent parking/);
  ui.host.find('reminder-edit-hours').click();
  ui.host.find('reminder-digest-at').value='17:00';
  ui.host.all().find(n=>n.tag==='form').dispatch('submit');
  assert.equal(ui.requests.length,1);
  const impacts=ui.host.all().filter(n=>n.dataset.reminderImpact);
  assert.deepEqual(impacts.map(n=>n.dataset.reminderImpact),[refund,file]);
  for(const row of impacts) assert.match(row.textContent,/17:00/);
  ui.host.key('discard').click();assert.equal(ui.host.find('reminder-digest-at').value,'17:00');
});
test('a session swap during the first reminder GET invalidates the entire wallet on 409',async t=>{
  const ui=harness(t);ui.host.find('reminder-toggle').click();ui.changeOwner();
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
  const ui=harness(t);ui.host.find('reminder-toggle').click();
  await ui.answer(0,{},403);assert.equal(ui.clears(),1);
  ui.panel.show(owner,'UTC');ui.host.find('reminder-toggle').click();ui.changeOwner();
  await ui.answer(1,wire());assert.equal(ui.clears(),2);assert.equal(ui.host.textContent,'');
});
