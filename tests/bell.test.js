import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KLEIN_PERIODS, periodFromText, periodMatching } from '../js/bell.js';

test('every Klein period starts before it ends, and the day runs in order', () => {
  for (const p of KLEIN_PERIODS) assert.ok(p.startTime < p.endTime, p.name);
  const order = KLEIN_PERIODS.filter((p) => !['5b', '5c', '34'].includes(p.id));
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i - 1].endTime <= order[i].startTime, order[i].name);
});

test('period text from a spreadsheet finds the right period', () => {
  for (const text of ['1', 'P1', 'Period 1', 'period 1', ' 1st ', 'Period 1']) {
    assert.equal(periodFromText(text)?.id, '1', text);
  }
  assert.equal(periodFromText('7th')?.id, '7');
  assert.equal(periodFromText('Advisory')?.id, 'adv');
  assert.equal(periodFromText('5B')?.id, '5b');
  assert.equal(periodFromText('5th C lunch')?.id, '5c');
  assert.equal(periodFromText('Period 5 - A lunch')?.id, '5a');
  assert.equal(periodFromText('Period 5 · A lunch')?.id, '5a'); // names saved before the hyphen still read
});

test('a bare 5, a period that does not exist, or text that is not a period matches nothing', () => {
  for (const text of ['5', '8', '0', '', 'Biology', '1a']) assert.equal(periodFromText(text), null, text);
});

test('the 3-4 block is its own period, from the start of 3rd to the end of 4th', () => {
  for (const text of ['3-4', 'Period 3-4', '3 - 4', '3/4']) assert.equal(periodFromText(text)?.id, '34', text);
  const block = periodFromText('3-4');
  assert.equal(block.startTime, periodFromText('3').startTime);
  assert.equal(block.endTime, periodFromText('4').endTime);
});

test('a class on exactly a period\u2019s times matches it; any other times match nothing', () => {
  assert.equal(periodMatching('09:03', '09:51')?.id, '3');
  assert.equal(periodMatching('11:28', '12:22')?.id, '5c');
  assert.equal(periodMatching('09:03', '10:45')?.id, '34');
  assert.equal(periodMatching('09:03', '09:50'), null);
  assert.equal(periodMatching('09:03', null), null);
});
