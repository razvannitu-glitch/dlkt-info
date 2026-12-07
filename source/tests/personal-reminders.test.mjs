import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_REMINDER_BOOK as empty, parseReminderBook, setReminderRule, upsertReminderCase,
  removeReminderCase, previewReminder, wallTimeToUtc,
} from '../.build/src/personal/reminders.js';

const id = 'd39ed676-8251-4ac1-aa98-647cde600abc';
const asDate = s => new Date(s);
const at = s => asDate(s).toISOString();
const now = asDate('2026-12-07T13:00Z');
const parking = {id, kind:'parking', title:'Parcare', dueAt:at('2026-12-07T15:00Z'),
  resolved:false, amountCents:null, actionable:false, override:null, allowDuringQuiet:false};
const rule = (kind, changes) => ({...empty.rules[kind], ...changes});
const instantRule = (kind, changes = {}) => rule(kind, {mode:'alert', ...changes});
const project = (book, item, cutoff = now) => previewReminder(book, item, 'Europe/Bucharest', cutoff);

test('manual parking inherits a noninterrupting default and consent applies at category or case level', () => {
  assert.deepEqual(project(empty, parking).map(x=>[x.at,x.mode]),
    [[at('2026-12-07T14:45Z'),'profile'],[at('2026-12-07T15:00Z'),'profile']]);
  const saved = setReminderRule(empty,'parking',instantRule('parking'));
  const once = {...parking, override:rule('parking',{offsetsMinutes:[-30]})};
  assert.deepEqual(project(saved, once), [{at:at('2026-12-07T14:30Z'),mode:'profile',reason:'scheduled'}]);
  assert.equal(project(saved, parking).every(x=>x.mode==='alert'), true);
  assert.equal(empty.rules.parking.mode, 'profile');
});

test('resolving or rescheduling replaces obsolete slots, and a past reminder never sends retrospectively', () => {
  const saved = upsertReminderCase(empty, parking);
  assert.deepEqual(project(saved, saved.cases[0], asDate('2026-12-07T14:59Z')).map(x=>x.at), [parking.dueAt]);
  assert.deepEqual(project(saved, parking, asDate('2026-12-07T15:00:00.001Z')), []);
  const changed = upsertReminderCase(saved, {...parking,dueAt:at('2026-12-07T16:00Z')});
  assert.equal(changed.cases.length, 1);
  assert.deepEqual(project(changed, changed.cases[0]).map(x=>x.at), [at('2026-12-07T15:45Z'),at('2026-12-07T16:00Z')]);
  const closed = upsertReminderCase(changed, {...changed.cases[0], resolved:true});
  assert.deepEqual(project(closed, closed.cases[0]), []);
  assert.equal(removeReminderCase(closed, id.toUpperCase()).cases.length, 0);
});

test('an existing parking app can own expiry while DLKT previews one warning about a conflicting appointment', () => {
  const book = setReminderRule(empty,'parking',instantRule('parking',{overlapLeadMinutes:10}));
  // Bucharest local: expiry 17:00 during a 16:30 to 17:30 appointment. Warn at 16:20.
  const item = {...parking, busy:{startAt:at('2026-12-07T14:30Z'),endAt:at('2026-12-07T15:30Z')}};
  assert.deepEqual(project(book,item), [{at:at('2026-12-07T14:20Z'),mode:'alert',reason:'overlap'}]);
  assert.deepEqual(project(book,item,asDate('2026-12-07T14:21Z')), []);
  assert.deepEqual(project(book,{...item,resolved:true}), []);
  assert.deepEqual(project(book,parking), []);
  assert.deepEqual(project(book,{...item,dueAt:item.busy.endAt}), []);
  assert.deepEqual(project(book,{...item,dueAt:at('2026-12-07T14:00Z')}), []);
  assert.equal(project(book,{...item,dueAt:item.busy.startAt}).length,1);
});

test('a refund needs a known EUR amount at a positive threshold and file attention only follows an actionable case', () => {
  const book = setReminderRule(empty,'refund',instantRule('refund',{minRefundCents:500}));
  const item = {...parking,kind:'refund'};
  for (const amountCents of [499,null]) assert.deepEqual(project(book,{...item,amountCents}), []);
  assert.equal(project(book,{...item,amountCents:500})[0].at,item.dueAt);
  const files = setReminderRule(book,'file',instantRule('file',{actionableOnly:true}));
  assert.deepEqual(project(files,{...item,kind:'file'}), []);
  assert.equal(project(files,{...item,kind:'file',actionable:true}).length, 1);
});

test('quiet windows include start, exclude end, support crossing midnight and require an explicit exception', () => {
  const book = parseReminderBook({...setReminderRule(empty,'parking',instantRule('parking',{offsetsMinutes:[0]})),
    quiet:{start:'22:00',end:'07:00'}});
  for (const local of ['22:00','23:59','00:00','06:59','07:00','21:59']) {
    const item = {...parking,dueAt:wallTimeToUtc('2026-12-08T'+local,'Europe/Bucharest')};
    const quiet = !['07:00','21:59'].includes(local);
    assert.deepEqual(project(book,item), [{at:item.dueAt,mode:quiet?'profile':'alert',reason:quiet?'quiet':'scheduled'}]);
    assert.equal(project(book,{...item,allowDuringQuiet:true})[0].mode,'alert');
  }
  const afternoon = parseReminderBook({...book,quiet:{start:'15:00',end:'18:00'}});
  assert.equal(project(afternoon,parking)[0].reason, 'quiet');
});

test('past triggers still appear in an upcoming digest once, never in another digest after their slot elapsed', () => {
  const book = parseReminderBook({...setReminderRule(empty,'parking',rule('parking',{mode:'digest',offsetsMinutes:[-60,-15,0]})),
    digestAt:'18:00'});
  const pending = project(book,parking,asDate('2026-12-07T15:59Z'));
  assert.deepEqual(pending,[{at:at('2026-12-07T16:00Z'),mode:'digest',reason:'scheduled'}]);
  assert.deepEqual(project(book,parking,asDate('2026-12-07T16:00:00.001Z')),[]);
});

test('civil inputs in a gap or twice in a fold are rejected, independent of browser timezone', () => {
  assert.equal(wallTimeToUtc('2026-12-07T17:00','Europe/Bucharest'),at('2026-12-07T15:00Z'));
  assert.equal(wallTimeToUtc('2026-01-01T00:01','Asia/Kathmandu'),at('2025-12-31T18:16Z'));
  assert.throws(()=>wallTimeToUtc('2026-03-08T02:30','America/New_York'),/REMINDER_LOCAL_TIME_MISSING/);
  assert.throws(()=>wallTimeToUtc('2026-11-01T01:30','America/New_York'),/REMINDER_LOCAL_TIME_AMBIGUOUS/);
  assert.throws(()=>wallTimeToUtc('2026-02-30T12:00','UTC'),/REMINDER_BOOK_INVALID/);
  assert.throws(()=>wallTimeToUtc('2026-12-07T12:00','No/Timezone'),/REMINDER_BOOK_INVALID/);
});

test('a digest skips to the first real minute in a spring gap and cannot repeat on a folded local date', () => {
  function slot(target,trigger) {
    const book = {...empty,digestAt:target};
    const item = {...parking,dueAt:at(trigger),override:rule('parking',{mode:'digest',offsetsMinutes:[0]})};
    return previewReminder(book,item,'America/New_York',asDate(trigger))[0].at;
  }
  assert.equal(slot('02:30','2026-03-08T05:00Z'),at('2026-03-08T07:00Z'));
  assert.equal(slot('01:30','2026-11-01T04:00Z'),at('2026-11-01T05:30Z'));
  assert.equal(slot('01:30','2026-11-01T06:05Z'),at('2026-11-02T06:30Z'));
});

test('the JSON contract bounds private content, rejects duplicate identities and separates categories', () => {
  const saved = upsertReminderCase(empty, {...parking,title:'  Parcare  '});
  assert.equal(saved.cases[0].title,'Parcare');
  assert.deepEqual(parseReminderBook(JSON.parse(JSON.stringify(saved))),saved);
  assert.deepEqual(parseReminderBook({...empty,rules:{...empty.rules,parking: {
    mode:'profile',offsetsMinutes:[0,-15],minRefundCents:null,actionableOnly:false}},cases:[parking]}),saved);
  for (const bad of [
    {...empty,cases:[parking,{...parking,id:id.toUpperCase()}]}, {...empty,quiet:{start:'00:00',end:'00:00'}},
    {...empty,digestAt:'24:00'}, {...empty,cases:Array(25).fill(parking)}, {...empty,cases:[{...parking,title:'\nPrivate'}]},
    {...empty,cases:[{...parking,title:'🙂'.repeat(81)}]}, {...empty,cases:[{...parking,amountCents:10}]},
    {...empty,cases:[{...parking,secret:'private'}]}, {...empty,cases:[{...parking,busy:{startAt:parking.dueAt,endAt:parking.dueAt}}]},
  ]) assert.throws(()=>parseReminderBook(bad),/REMINDER_BOOK_INVALID/);
  for (const bad of [{offsetsMinutes:[0,0]}, {offsetsMinutes:[]}, {offsetsMinutes:[43_201]}, {offsetsMinutes:[1.5]},
    {offsetsMinutes:[0,1,2,3]}, {actionableOnly:true}, {minRefundCents:0}, {overlapLeadMinutes:1441}]) {
    assert.throws(()=>setReminderRule(empty,'parking', rule('parking',bad)),/REMINDER_BOOK_INVALID/);
  }
});
