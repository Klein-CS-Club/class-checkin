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

test('one line out and a different one in, in the same place, is read as a rename', () => {
  const plan = planListEdit(students, text('Ann Adams', 'Zed Zane', 'Cy Clark'));
  assert.deepEqual(plan.renames, [{ id: 'b', from: 'Bob Brown', to: 'Zed Zane' }]);
});

test('when the leftovers do not pair up, nothing is guessed: old ones removed, new ones added', () => {
  const plan = planListEdit(students, text('Ann Adams', 'Zed Zane', 'Yu Young', 'Xi Xu'));
  assert.deepEqual(plan.renames, []);
  assert.deepEqual(plan.removes.map((r) => r.id).sort(), ['b', 'c']);
  assert.deepEqual(plan.adds, ['Zed Zane', 'Yu Young', 'Xi Xu']);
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
