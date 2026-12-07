import {previewReminder, type ReminderBook, type ReminderCase} from './reminders.js';

interface ReminderGroup {
  readonly at: string;
  readonly mode: 'alert' | 'digest' | 'profile';
  readonly cases: readonly ReminderCase[];
}

/** Show a shared digest as a single interruption, while retaining each individually requested alert. */
export function upcomingReminderGroups(book: ReminderBook, timezone: string, now: Date, includeProfile = false): ReminderGroup[] {
  const groups: ReminderGroup[] = [];
  const digests = new Map<string, ReminderCase[]>();
  for (const item of book.cases) {
    for (const occurrence of previewReminder(book, item, timezone, now)) {
      if (occurrence.mode === 'alert' || occurrence.mode === 'profile' && includeProfile) {
        groups.push({at: occurrence.at, mode: occurrence.mode, cases: [item]});
      } else if (occurrence.mode === 'digest') {
        const cases = digests.get(occurrence.at);
        if (cases) cases.push(item);
        else digests.set(occurrence.at, [item]);
      }
    }
  }
  for (const [at, cases] of digests) groups.push({at, mode: 'digest', cases});
  return groups.sort((left, right) => left.at.localeCompare(right.at));
}
