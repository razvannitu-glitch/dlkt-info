import { previewReminder } from './personal-reminders.js';
/** Show a shared digest as a single interruption, while retaining each individually requested alert. */
export function upcomingReminderGroups(book, timezone, now, includeProfile = false) {
    const groups = [];
    const digests = new Map();
    for (const item of book.cases) {
        for (const occurrence of previewReminder(book, item, timezone, now)) {
            if (occurrence.mode === 'alert' || occurrence.mode === 'profile' && includeProfile) {
                groups.push({ at: occurrence.at, mode: occurrence.mode, cases: [item] });
            }
            else if (occurrence.mode === 'digest') {
                const cases = digests.get(occurrence.at);
                if (cases)
                    cases.push(item);
                else
                    digests.set(occurrence.at, [item]);
            }
        }
    }
    for (const [at, cases] of digests)
        groups.push({ at, mode: 'digest', cases });
    return groups.sort((left, right) => left.at.localeCompare(right.at));
}
