import assert from 'node:assert/strict';
import { test } from 'node:test';

// New York's clocks went forward on 8 March 2026 and back on 1 November.
process.env.TZ = 'America/New_York';
const { DAY, fromClock, HOUR, MIN, ticks, toClock } = await import('../dist/clock.js');

test('a day is 24 hours tall and starts at midnight, whatever the clocks did', () => {
  for (const [day, hours] of [
    ['2026-03-08', 23],
    ['2026-11-01', 25],
    ['2026-06-10', 24],
  ]) {
    const start = Date.parse(`${day}T00:00:00Z`);
    assert.equal(fromClock(start + DAY) - fromClock(start), hours * HOUR, day);
    assert.equal(toClock(fromClock(start)), start, day);
  }
});

test('dates are marked no closer than there is room for', () => {
  const to = Date.parse('2026-06-10T00:00:00Z');
  const room = 40;
  for (const span of [2 * HOUR, DAY, 7 * DAY, 60 * DAY, 365 * DAY, 4000 * DAY]) {
    const msPerPx = span / 800;
    const marks = ticks(to - span, to, msPerPx, room).map(tick => tick.c);
    assert.ok(marks.length > 1, `${span / MIN} minutes has marks`);
    for (let i = 1; i < marks.length; i++)
      assert.ok(marks[i] - marks[i - 1] >= msPerPx * room * 0.7, `${span / MIN} minutes`);
  }
});
