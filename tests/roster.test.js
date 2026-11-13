import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rosterRows, rosterRowsFrom, planRoster, ROSTER_TEMPLATE } from '../js/roster.js';

test('the template is a valid roster file', () => {
  const { rows, error } = rosterRows(ROSTER_TEMPLATE);
  assert.equal(error, undefined);
  assert.equal(rows.length, 4);
  const { groups, skipped } = planRoster(rows, []);
  assert.deepEqual(skipped, []);
  assert.deepEqual(groups.map((g) => g.name), ['Period 1 - English 9', 'Period 2 - English 10', 'Period 5 - B lunch - Creative Writing']);
});

test('First and Last columns work, and a file without Period is explained', () => {
  const ok = rosterRows('Period,First,Last\n3,Ann,Adams\n');
  assert.equal(ok.rows[0].name, 'Ann Adams');
  assert.match(rosterRows('Name\nAnn Adams\n').error, /Period column/);
});

test('rows for a class already on the device go into it; new periods get Klein times', () => {
  const classes = [{ id: 'c1', name: 'Period 1 - English 9' }];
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

// ---------- A school export: Last Name, First Name, Shared Classes ----------
import { classesFromCell } from '../js/roster.js';

test('a Shared Classes cell gives the period and a readable course name', () => {
  assert.deepEqual(classesFromCell('6 ROBOTICS 1111 / 01'), [{ period: '6', course: 'Robotics' }]);
  assert.deepEqual(classesFromCell('3-4 DESIGN LAB 2222 / 01'), [{ period: '3-4', course: 'Design Lab' }]);
  assert.deepEqual(classesFromCell('ADVISORY 10TH GRADE 3333 / 11'), [{ period: 'Advisory', course: 'Advisory 10th Grade' }]);
});

test('a student in two classes has them in one cell, separated by a comma', () => {
  assert.deepEqual(classesFromCell('2 ECONOMICS 4444 / 02, ADVISORY 10TH GRADE 3333 / 11').map((c) => c.period), ['2', 'Advisory']);
  assert.deepEqual(classesFromCell(''), []);
});

test('Last Name, First Name and Shared Classes make one row per student per class', () => {
  const { rows, error } = rosterRowsFrom([
    ['Last Name', 'First Name', 'Shared Classes'],
    ['Adams', 'Ann', '1 ECONOMICS 4444 / 01'],
    ['Brown', 'Bob', '2 ECONOMICS 4444 / 02, ADVISORY 10TH GRADE 3333 / 11'],
  ]);
  assert.equal(error, undefined);
  assert.deepEqual(rows.map((r) => [r.period, r.name]), [['1', 'Ann Adams'], ['2', 'Bob Brown'], ['Advisory', 'Bob Brown']]);
  const { groups, skipped } = planRoster(rows, []);
  assert.deepEqual(skipped, []);
  assert.deepEqual(groups.map((g) => g.name), ['Period 1 - Economics', 'Period 2 - Economics', 'Advisory 10th Grade']);
});

test('the 3-4 block becomes one class and is not mistaken for Period 3', () => {
  const { rows } = rosterRowsFrom([['Last Name', 'First Name', 'Shared Classes'], ['Cole', 'Cy', '3-4 DESIGN LAB 2222 / 01']]);
  const { groups } = planRoster(rows, [{ id: 'c3', name: 'Period 3 - Art' }]);
  assert.equal(groups[0].existingId, null);
  assert.equal(groups[0].name, 'Period 3-4 - Design Lab');
  assert.equal(groups[0].startTime, '09:03');
  assert.equal(groups[0].endTime, '10:45');
  const again = planRoster(rows, [{ id: 'c34', name: 'Period 3-4 - Design Lab' }]);
  assert.equal(again.groups[0].existingId, 'c34');
});
