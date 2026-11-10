import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rosterRows, planRoster, ROSTER_TEMPLATE } from '../js/roster.js';

test('the template is a valid roster file', () => {
  const { rows, error } = rosterRows(ROSTER_TEMPLATE);
  assert.equal(error, undefined);
  assert.equal(rows.length, 4);
  const { groups, skipped } = planRoster(rows, []);
  assert.deepEqual(skipped, []);
  assert.deepEqual(groups.map((g) => g.name), ['Period 1 · English 9', 'Period 2 · English 10', 'Period 5 · B lunch · Creative Writing']);
});

test('First and Last columns work, and a file without Period is explained', () => {
  const ok = rosterRows('Period,First,Last\n3,Ann,Adams\n');
  assert.equal(ok.rows[0].name, 'Ann Adams');
  assert.match(rosterRows('Name\nAnn Adams\n').error, /Period column/);
});

test('rows for a class already on the device go into it; new periods get Klein times', () => {
  const classes = [{ id: 'c1', name: 'Period 1 · English 9' }];
  const { rows } = rosterRows('Period,Name\n1,Ann Adams\nperiod 1,Bob Brown\n4,Cy Clark\n');
  const { groups } = planRoster(rows, classes);
  assert.equal(groups[0].existingId, 'c1');
  assert.deepEqual(groups[0].names, ['Ann Adams', 'Bob Brown']);
  assert.equal(groups[1].existingId, null);
  assert.equal(groups[1].startTime, '09:57');
  assert.equal(groups[1].endTime, '10:45');
});

test('a bare 5, an unknown period and a nameless row are skipped with a reason', () => {
  const { rows } = rosterRows('Period,Name\n5,Ann Adams\n9,Bob Brown\n2,\n');
  const { groups, skipped } = planRoster(rows, []);
  assert.equal(groups.length, 0);
  assert.equal(skipped.length, 3);
  assert.match(skipped[0], /5A, 5B or 5C/);
});
