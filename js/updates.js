// The update log, newest first. When you ship a change the teacher should know about, add an entry
// at the top with a new `version` (the date, YYYY-MM-DD) and a few plain sentences. The next time the
// teacher opens Attendance after loading the new code, a "What's new" note shows once.
export const UPDATES = [
  {
    version: '2026-11-10',
    notes: [
      'New classes can start from Klein High’s 2026–27 bell schedule: pick the period and the times fill in.',
      'Classes → Import roster loads every period from one Excel or CSV file, so rosters can be typed on a computer and opened here.',
      'Import roster also reads the school’s list with Last Name, First Name and Shared Classes, as it comes.',
      'Attendance reminds you to download a backup when it has been a week.',
      'Each update keeps a copy of your data from just before it, which you can download.',
    ],
  },
];

export const LATEST_UPDATE = UPDATES[0].version;
