// A roster file for every period at once: one CSV with a Period column, a Name column (or First and Last)
// and an optional Course column. She can type it on a computer and carry it to the tablet.
// planRoster turns its rows into what an import would do; the Classes page shows that and then applies it.
import { parseCsv, toCsv } from './csv.js';
import { periodFromText } from './bell.js';

export const ROSTER_HEADER = ['Period', 'Course', 'Name'];
// Made-up names, like the demo.
export const ROSTER_TEMPLATE = toCsv(ROSTER_HEADER, [
  ['1', 'English 9', 'Maya Johnson'],
  ['1', 'English 9', 'Liam Carter'],
  ['2', 'English 10', 'Sofía Ramírez'],
  ['5B', 'Creative Writing', 'Noah Kim'],
]);

// "Robotics", from "ROBOTICS": the school writes course names in capitals.
const titleCase = (text) => text.toLowerCase().replace(/(^|[\s/-])(\p{L})/gu, (_, gap, ch) => gap + ch.toUpperCase());

// A "Shared Classes" cell: one class, or several separated by commas, each like
// "6 ROBOTICS 1111 / 01", "3-4 DESIGN LAB 2222 / 01" or "ADVISORY 10TH GRADE 3333 / 11".
// That is the period (a number, "3-4", or Advisory), the course name, then the school's course code and
// section, which are dropped. Returns [{ period, course }]; an entry it can't read keeps its whole text as the
// period so the import can say which one it skipped.
export function classesFromCell(cell) {
  return String(cell).split(/\s*,\s*(?=(?:\d{1,2}(?:\s*-\s*\d{1,2})?\s|advisory\b))/i)
    .map((entry) => entry.trim()).filter(Boolean).map((entry) => {
      const m = /^(\d{1,2}(?:\s*-\s*\d{1,2})?|advisory)\s*(.*?)\s*(?:\d+\s*\/\s*\d+)?$/i.exec(entry);
      if (!m) return { period: entry, course: '' };
      const [, period, rest] = m;
      const course = rest.replace(/\s+\d{3,}$/, '').trim(); // the course code
      if (/^advisory$/i.test(period)) return { period: 'Advisory', course: titleCase(`${period} ${course}`.trim()) };
      return { period: period.replace(/\s+/g, ''), course: titleCase(course) };
    });
}

// Rows of { period, course, name } from the CSV text, or { error } when it has no Period and Name columns.
export const rosterRows = (text) => rosterRowsFrom(parseCsv(text));

// The same, from rows that are already split into cells (a CSV or the first sheet of an .xlsx).
export function rosterRowsFrom(rows) {
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const shared = col('shared classes', 'classes', 'schedule', 'sections');
  const period = col('period', 'per', 'class period');
  const course = col('course', 'class', 'subject', 'class name');
  const name = col('name', 'student', 'student name', 'full name');
  const first = col('first', 'first name', 'given name');
  const last = col('last', 'last name', 'family name', 'surname');
  if ((period < 0 && shared < 0) || (name < 0 && (first < 0 || last < 0))) {
    return { error: 'The file needs a Period column (or Shared Classes) and a Name column (or First and Last). Download the template to see how.' };
  }
  const nameOf = (r) => (name >= 0 ? r[name] ?? '' : `${r[first] ?? ''} ${r[last] ?? ''}`).trim();
  if (period < 0) {
    // A school export: one row per student, with their classes in one cell.
    return { rows: rows.slice(1).flatMap((r) => classesFromCell(r[shared] ?? '').map((c) => ({ ...c, name: nameOf(r) }))).filter((r) => r.period || r.name) };
  }
  const out = rows.slice(1).map((r) => ({
    period: (r[period] ?? '').trim(),
    course: course >= 0 ? (r[course] ?? '').trim() : '',
    name: nameOf(r),
  })).filter((r) => r.period || r.name);
  return { rows: out };
}

// Groups rows by Klein period. A period that matches a class already on the device (its name starts with the
// period's name) adds to it; otherwise a new class is planned with Klein's times. Rows whose period isn't
// one of Klein's, or has no name, are returned in `skipped` with the reason.
export function planRoster(rows, classes) {
  const groups = new Map();
  const skipped = [];
  for (const row of rows) {
    const period = periodFromText(row.period);
    if (!row.name) { skipped.push(`Period ${row.period}: a row has no name.`); continue; }
    if (!period) {
      const bare5 = /^5(th)?$/i.test(row.period);
      const why = bare5 ? 'Period 5 depends on lunch. Write 5A, 5B or 5C.' : `“${row.period}” isn’t a Klein High period.`;
      if (!skipped.includes(why)) skipped.push(why);
      continue;
    }
    const wanted = period.name.toLowerCase();
    // A class you have already: named exactly the period, or the period followed by a space (not "3" for "3-4").
    const existing = classes.find((c) => c.name.toLowerCase() === wanted || c.name.toLowerCase().startsWith(`${wanted} `));
    // "Advisory 10th Grade" already says the period, so it isn't written twice.
    const named = !row.course ? period.name
      : row.course.toLowerCase().startsWith(wanted) ? row.course : `${period.name} - ${row.course}`;
    const name = existing?.name ?? named;
    if (!groups.has(period.id)) {
      groups.set(period.id, {
        period, name, existingId: existing?.id ?? null, names: [],
        startTime: period.startTime, endTime: period.endTime,
      });
    }
    groups.get(period.id).names.push(row.name);
  }
  // In the order of the school day, so new classes land in the sidebar the way the day runs.
  const byTime = (a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime);
  return { groups: [...groups.values()].sort(byTime), skipped };
}
