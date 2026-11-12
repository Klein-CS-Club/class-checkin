// "Edit list": a class's roster as text, one name per line. planListEdit works out what the edited text means
// for the students already on the roster, so the dialog can show it before anything is saved.
import { tidyName, sameName } from './names.js';

// students: [{ id, name }] in the order they were shown. text: the edited box.
// Returns { renames: [{ id, from, to }], adds: [name], removes: [{ id, name }], duplicates: [name] }.
//
// - A line equal to a current name leaves that student alone.
// - A line that differs only by case, accents or spacing renames that student (a spelling fix).
// - What is left over, current students on one side and new lines on the other: when there are the same
//   number of each they are paired in order as renames (the edited line sits where the old one was).
//   With different numbers, no guess is made: the old ones are removed and the new ones are added.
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
  const renames = [];
  const unmatched = [];
  const takeBy = (match, line) => {
    const at = free.findIndex(match);
    return at < 0 ? null : free.splice(at, 1)[0];
  };
  const left = [];
  for (const line of lines) {
    if (takeBy((s) => s.name === line, line)) continue;
    left.push(line);
  }
  for (const line of left) {
    const s = takeBy((x) => sameName(x.name, line), line);
    if (s) renames.push({ id: s.id, from: s.name, to: line });
    else unmatched.push(line);
  }

  if (free.length === unmatched.length) {
    free.forEach((s, i) => renames.push({ id: s.id, from: s.name, to: unmatched[i] }));
    return { renames, adds: [], removes: [], duplicates };
  }
  return { renames, adds: unmatched, removes: free.map(({ id, name }) => ({ id, name })), duplicates };
}

export const hasChanges = (plan) => !!(plan.renames.length || plan.adds.length || plan.removes.length);
