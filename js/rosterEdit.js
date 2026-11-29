// "Edit list": a class's roster as text, one name per line. planListEdit works out what the edited text means
// for the students already on the roster, so the dialog can show it before anything is saved.
import { tidyName, sameName, normalizeName } from './names.js';

// Number of single-letter edits (insert, delete, change) between two strings.
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// Could these be the same person with a typo fixed? A few letters apart, and not most of the name.
function looksLikeSameName(a, b) {
  const x = normalizeName(a);
  const y = normalizeName(b);
  const d = distance(x, y);
  return d <= 3 && d <= Math.max(x.length, y.length) * 0.35;
}

// students: [{ id, name }] in the order they were shown. text: the edited box.
// Returns { renames: [{ id, from, to }], adds: [name], removes: [{ id, name }], duplicates: [name] }.
//
// - A line equal to a current name leaves that student alone.
// - A line that differs only by case, accents or spacing renames that student (a spelling fix).
// - Of what is left, a new line pairs with a current student only when the names are a few letters apart
//   ("Bob Brown" to "Bob Browne"), so a typo fix keeps the student's attendance. Anything else is a removal of
//   the old name and a new student, so one person's attendance never moves to another.
// - A name written twice is only counted once; the repeat is reported in `duplicates`.
export function planListEdit(students, text) {
  const lines = [];
  const duplicates = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const name = tidyName(raw);
    if (!name) continue;
    if (lines.some((l) => sameName(l, name))) duplicates.push(name);
    else lines.push(name);
  }

  const free = students.map((s) => ({ ...s }));
  const take = (match) => {
    const at = free.findIndex(match);
    return at < 0 ? null : free.splice(at, 1)[0];
  };
  const renames = [];
  const left = lines.filter((line) => !take((s) => s.name === line));
  const unmatched = [];
  for (const line of left) {
    const s = take((x) => sameName(x.name, line));
    if (s) renames.push({ id: s.id, from: s.name, to: line });
    else unmatched.push(line);
  }

  // Closest pairs first, each name used once.
  const pairs = [];
  unmatched.forEach((line, i) => free.forEach((s, j) => {
    if (looksLikeSameName(s.name, line)) pairs.push({ i, j, d: distance(normalizeName(s.name), normalizeName(line)) });
  }));
  pairs.sort((p, q) => p.d - q.d || p.i - q.i);
  const usedLine = new Set();
  const usedStudent = new Set();
  for (const { i, j } of pairs) {
    if (usedLine.has(i) || usedStudent.has(j)) continue;
    usedLine.add(i);
    usedStudent.add(j);
    renames.push({ id: free[j].id, from: free[j].name, to: unmatched[i] });
  }
  return {
    renames,
    adds: unmatched.filter((_, i) => !usedLine.has(i)),
    removes: free.filter((_, j) => !usedStudent.has(j)).map(({ id, name }) => ({ id, name })),
    duplicates,
  };
}

export const hasChanges = (plan) => !!(plan.renames.length || plan.adds.length || plan.removes.length);
