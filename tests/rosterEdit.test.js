import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planListEdit, hasChanges } from '../js/rosterEdit.js';

const students = [
  { id: 'a', name: 'Ann Adams' }, { id: 'b', name: 'Bob Brown' }, { id: 'c', name: 'Cy Clark' },
];
const text = (...names) => names.join('\n');

test('the list as it is means no changes', () => {
  const plan = planListEdit(students, text('Ann Adams', 'Bob Brown', 'Cy Clark'));
  assert.equal(hasChanges(plan), false);
});

test('fixing a spelling in place is a rename, and the student keeps their id', () => {
  const plan = planListEdit(students, text('Ann Adams', 'Bob Browne', 'Cy Clark'));
  assert.deepEqual(plan.renames, [{ id: 'b', from: 'Bob Brown', to: 'Bob Browne' }]);
  assert.deepEqual([plan.adds, plan.removes], [[], []]);
});

test('a change of case or accents only is a rename too', () => {
  const plan = planListEdit([{ id: 'j', name: 'jose hernandez' }], 'José Hernández');
  assert.deepEqual(plan.renames, [{ id: 'j', from: 'jose hernandez', to: 'José Hernández' }]);
});

test('deleting a line removes that student; adding a line adds one', () => {
  const removed = planListEdit(students, text('Ann Adams', 'Cy Clark'));
  assert.deepEqual(removed.removes, [{ id: 'b', name: 'Bob Brown' }]);
  const added = planListEdit(students, text('Ann Adams', 'Bob Brown', 'Cy Clark', 'Dee Davis'));
  assert.deepEqual(added.adds, ['Dee Davis']);
  assert.equal(added.removes.length, 0);
});

test('a name a few letters away is a rename; an unrelated name is a removal plus a new student', () => {
  const close = planListEdit(students, text('Ann Adams', 'Bob Browne', 'Cy Clark'));
  assert.deepEqual(close.renames, [{ id: 'b', from: 'Bob Brown', to: 'Bob Browne' }]);
  // Zed Zane has nothing to do with Bob Brown, so Bob's attendance must not move to Zed.
  const unrelated = planListEdit(students, text('Ann Adams', 'Zed Zane', 'Cy Clark'));
  assert.deepEqual(unrelated.renames, []);
  assert.deepEqual(unrelated.removes, [{ id: 'b', name: 'Bob Brown' }]);
  assert.deepEqual(unrelated.adds, ['Zed Zane']);
});

test('a shared first name alone is not enough to call it the same student', () => {
  const plan = planListEdit([{ id: 'a', name: 'Ann Adams' }], 'Ann Archer');
  assert.deepEqual(plan.renames, []);
  assert.equal(plan.removes.length, 1);
  assert.deepEqual(plan.adds, ['Ann Archer']);
});

test('two typo fixes at once pair with the right students', () => {
  const plan = planListEdit(students, text('Anne Adams', 'Bob Brown', 'Cyy Clark'));
  assert.deepEqual(plan.renames.map((r) => [r.id, r.to]).sort(), [['a', 'Anne Adams'], ['c', 'Cyy Clark']]);
});

test('blank lines are ignored, "Last, First" is flipped, and a repeated name is counted once', () => {
  const plan = planListEdit(students, text('Ann Adams', '', 'Brown, Bob', 'Cy Clark', 'cy clark'));
  assert.equal(hasChanges(plan), false);
  assert.deepEqual(plan.duplicates, ['cy clark']);
});

test('an empty box removes everyone', () => {
  const plan = planListEdit(students, '  \n\n');
  assert.equal(plan.removes.length, 3);
});
