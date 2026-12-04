// The update log, newest first. When you ship a change the teacher should know about, add an entry
// at the top with a new `version` (the date, YYYY-MM-DD) and a few plain sentences. The next time the
// teacher opens Attendance after loading the new code, a "What's new" note shows once.
export const UPDATES = [
  {
    version: '2026-12-03',
    notes: [
      'Your browser can now offer to save your PIN when you set it in Settings, so you can look it up if you forget it.',
      'You can add a PIN hint in Settings. It shows on the check-in screen after a wrong PIN.',
    ],
  },
  {
    version: '2026-11-13',
    notes: [
      'On Classes, move a class up or down with the arrows. The sidebar follows the same order.',
      'Class names made for you use a hyphen (Period 3 - Biology) instead of a dot that is hard to type.',
    ],
  },
  {
    version: '2026-11-12',
    notes: [
      'On Classes, tick students to delete several at once, or use Edit list to fix spellings and add or remove names in one go.',
    ],
  },
  {
    version: '2026-11-11',
    notes: [
      'Add class and Edit class have a Klein High period picker (2026–27 bell schedule) that fills in the times.',
      'Import roster loads every period from one Excel or CSV file, including the school’s list with Shared Classes.',
      'Settings shows your last backup and puts a dot on Settings when it is time for a new one. Each update also keeps a copy of your data from just before it.',
    ],
  },
];

export const LATEST_UPDATE = UPDATES[0].version;
