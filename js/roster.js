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

// Rows of { period, course, name } from the CSV text, or { error } when it has no Period and Name columns.
export const rosterRows = (text) => rosterRowsFrom(parseCsv(text));

// The same, from rows that are already split into cells (a CSV or the first sheet of an .xlsx).
export function rosterRowsFrom(rows) {
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const period = col('period', 'per', 'class period');
  const course = col('course', 'class', 'subject', 'class name');
  const name = col('name', 'student', 'student name', 'full name');
  const first = col('first', 'first name', 'given name');
  const last = col('last', 'last name', 'family name', 'surname');
  if (period < 0 || (name < 0 && (first < 0 || last < 0))) {
    return { error: 'The file needs a Period column and a Name column (or First and Last). Download the template to see how.' };
  }
  const out = rows.slice(1).map((r) => ({
    period: (r[period] ?? '').trim(),
    course: course >= 0 ? (r[course] ?? '').trim() : '',
    name: (name >= 0 ? r[name] ?? '' : `${r[first] ?? ''} ${r[last] ?? ''}`).trim(),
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
    const existing = classes.find((c) => c.name.toLowerCase().startsWith(wanted));
    const name = existing?.name ?? (row.course ? `${period.name} · ${row.course}` : period.name);
    if (!groups.has(period.id)) {
      groups.set(period.id, {
        period, name, existingId: existing?.id ?? null, names: [],
        startTime: period.startTime, endTime: period.endTime,
      });
    }
    groups.get(period.id).names.push(row.name);
  }
  return { groups: [...groups.values()], skipped };
}
