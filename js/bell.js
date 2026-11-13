// Klein High School's 2026-2027 bell schedule, from https://kleinhs.kleinisd.net/page/bell-schedule/.
// Plain data: Add class and the roster import read it to fill in start and end times.
// 5th period depends on the student's lunch, so it has one entry per lunch. For B lunch the lunch
// falls inside the class (11:52 to 12:22); the start and end times here are the whole stretch.

export const KLEIN_PERIODS = [
  { id: '1', name: 'Period 1', startTime: '07:15', endTime: '08:03' },
  { id: '2', name: 'Period 2', startTime: '08:09', endTime: '08:57' },
  { id: '3', name: 'Period 3', startTime: '09:03', endTime: '09:51' },
  { id: '4', name: 'Period 4', startTime: '09:57', endTime: '10:45' },
  { id: 'adv', name: 'Advisory', startTime: '10:51', endTime: '11:22' },
  { id: '5a', name: 'Period 5 - A lunch', startTime: '11:52', endTime: '12:47' },
  { id: '5b', name: 'Period 5 - B lunch', startTime: '11:28', endTime: '12:47' },
  { id: '5c', name: 'Period 5 - C lunch', startTime: '11:28', endTime: '12:22' },
  { id: '6', name: 'Period 6', startTime: '12:53', endTime: '13:41' },
  { id: '7', name: 'Period 7', startTime: '13:47', endTime: '14:35' },
  // A two-period block (the school lists it as "3-4"): from the start of 3rd to the end of 4th.
  { id: '34', name: 'Period 3-4', startTime: '09:03', endTime: '10:45' },
];

export const periodById = (id) => KLEIN_PERIODS.find((p) => p.id === id) ?? null;

// The period that runs exactly these times ("HH:mm"), or null for a class with its own times.
export const periodMatching = (startTime, endTime) =>
  KLEIN_PERIODS.find((p) => p.startTime === startTime && p.endTime === endTime) ?? null;

// What a teacher might type or put in a spreadsheet for a period: "1", "P1", "Period 1", "1st",
// "Advisory", "5A", "5th B lunch". Returns the period, or null when it isn't one of Klein's.
// A bare "5" is ambiguous (three lunches), so it matches nothing.
export function periodFromText(text) {
  if (/^(?:p|per|period)?\s*3\s*[-–/]\s*4$/i.test(String(text).trim())) return periodById('34');
  const t = String(text).trim().toLowerCase().replace(/[·.,_-]/g, ' ').replace(/\s+/g, ' ');
  if (!t) return null;
  if (/^adv(isory)?$/.test(t)) return periodById('adv');
  const m = /^(?:p|per|period)? ?([1-7])(?:st|nd|rd|th)?(?: ?(?:lunch )?([abc])(?: lunch)?)?$/.exec(t);
  if (!m) return null;
  const [, n, lunch] = m;
  if (n === '5') return lunch ? periodById(`5${lunch}`) : null;
  return lunch ? null : periodById(n);
}
