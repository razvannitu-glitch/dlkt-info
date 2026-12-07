import assert from 'node:assert/strict';
import test from 'node:test';
import {upcomingReminderGroups} from '../.build/src/personal/reminders-agenda.js';
import {EMPTY_REMINDER_BOOK, parseReminderBook} from '../.build/src/personal/reminders.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {reminderEnglish, reminderRomanian} from '../.build/src/personal/reminders-copy.js';
import {additionalReminderCopy} from '../.build/src/personal/reminders-languages.js';

test('the agenda groups a digest once and excludes resolved, quiet and profile-only items', () => {
  const rule = {...EMPTY_REMINDER_BOOK.rules.file, offsetsMinutes: [0]};
  function item(index, hour, mode, resolved = false) {
    return {id: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`, kind: 'file',
      title: String(index), dueAt: `2028-03-22T${hour}:00:00.000Z`, resolved,
      amountCents: null, actionable: true, override: {...rule, mode}, allowDuringQuiet: false};
  }
  const book = parseReminderBook({...EMPTY_REMINDER_BOOK, quiet: {start: '22:00', end: '07:00'}, digestAt: '18:00',
    cases: [item(1, '09', 'digest'), item(2, '12', 'alert'), item(3, '15', 'digest'), item(4, '23', 'alert'),
      item(5, '14', 'alert', true), item(6, '11', 'profile')]});
  const agenda = upcomingReminderGroups(book, 'UTC', new Date('2028-03-22T08:00:00Z'));
  assert.deepEqual(agenda.map(group => [group.at, group.mode, group.cases.map(item => item.title)]),
    [['2028-03-22T12:00:00.000Z', 'alert', ['2']], ['2028-03-22T18:00:00.000Z', 'digest', ['1', '3']]]);
});

test('all supported reader languages have every reminder label including delivery and privacy notices', () => {
  for (const {code} of LOCALES) {
    for (const key of Object.keys(reminderEnglish)) {
      const value = code === 'en' ? reminderEnglish[key] : code === 'ro' ? reminderRomanian[key] : additionalReminderCopy(code, key);
      assert.equal(typeof value, 'string', `${code}.${key}`);
      assert.ok(value.trim(), `${code}.${key}`);
    }
  }
  assert.equal(additionalReminderCopy('invalid', 'heading'), undefined);
});
