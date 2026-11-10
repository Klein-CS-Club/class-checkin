import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KLEIN_PERIODS, periodFromText } from '../js/bell.js';

test('every Klein period starts before it ends, and the day runs in order', () => {
  for (const p of KLEIN_PERIODS) assert.ok(p.startTime < p.endTime, p.name);
  const order = KLEIN_PERIODS.filter((p) => !['5b', '5c'].includes(p.id));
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
  assert.equal(periodFromText('Period 5 · A lunch')?.id, '5a');
});

test('a bare 5, a period that does not exist, or text that is not a period matches nothing', () => {
  for (const text of ['5', '8', '0', '', 'Biology', '1a']) assert.equal(periodFromText(text), null, text);
});
