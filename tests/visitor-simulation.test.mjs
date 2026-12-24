import assert from 'node:assert/strict';
import test from 'node:test';
import { shopMinute, simulateDay } from '../lib/admin/visitor-simulation.ts';

const dates = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10));
const allMinutes = Array.from({ length: 1440 }, (_, i) => i);
const sample = dates.map(date => ({ normal: simulateDay(date), active: simulateDay(date, allMinutes) }));

test('the Sri Lankan date changes at 18:30 UTC and stays fixed during a minute', () => {
  assert.deepEqual(shopMinute(Date.parse('2026-12-31T18:29:59.999Z')), { date: '2026-12-31', minute: 1439 });
  for (const seconds of ['00', '59']) {
    assert.deepEqual(shopMinute(Date.parse('2026-12-31T18:30:' + seconds + 'Z')), { date: '2027-01-01', minute: 0 });
  }
});

test('a new seed per day, stable reloads, and no rewriting past readings on tester arrival', () => {
  assert.equal(new Set(sample.map(({ normal }) => normal.join(','))).size, dates.length);
  const active = allMinutes.slice(600, 780);
  const day = simulateDay(dates[0], active);
  assert.deepEqual(day, simulateDay(dates[0], [...active, ...active]));
  assert.deepEqual(day.slice(0, 600), sample[0].normal.slice(0, 600));
  assert.notDeepEqual(day.slice(600, 780), sample[0].normal.slice(600, 780));
  assert.deepEqual(day.slice(0, 780), simulateDay(dates[0], allMinutes.slice(600)).slice(0, 780));
  // After testing ends, once the two paths meet they must use the same moves again.
  const meeting = day.findIndex((value, minute) => minute >= 780 && sample[0].normal[minute] === value);
  assert(meeting >= 780 && meeting < 1439);
  assert.deepEqual(day.slice(meeting), sample[0].normal.slice(meeting));
});

test('all 1,440 minutes obey the limits, even across time bands and with active testers', () => {
  for (const { normal, active } of sample) {
    assert.deepEqual(normal.slice(0, 360), active.slice(0, 360));
    for (const day of [normal, active]) {
      assert.equal(day.length, 1440);
      for (const [start, end, low, high] of [
        [0, 360, 0, 2], [360, 480, 0, 3], [480, 540, 1, 7], [540, 720, 3, 10],
        [720, 840, 5, 12], [840, 960, 1, 8], [960, 1020, 2, 10], [1020, 1320, 3, 12],
        [1320, 1439, 0, 12], [1439, 1440, 0, 1],
      ]) {
        assert(day.slice(start, end).every(n => Number.isInteger(n) && n >= low && n <= high));
      }
      for (let i = 1; i < day.length; i++) {
        if (i < 360) assert(day[i] !== 2 || day[i - 1] !== 2);
        else assert([1, 2].includes(Math.abs(day[i] - day[i - 1])));
      }
    }
  }
});

function checkMix(counts, targets, tolerance) {
  const size = counts.reduce((a,b) => a + b, 0);
  counts.forEach((count, i) => assert(Math.abs(count / size - targets[i]) < tolerance,
    'Observed ' + count / size + ', expected about ' + targets[i]));
}

test('overnight and core daytime frequencies match the baseline targets', () => {
  const overnight = [0, 0, 0];
  const daytime = [0, 0, 0];
  for (const { normal } of sample) {
    for (const n of normal.slice(0, 360)) overnight[n]++;
    for (const n of normal.slice(540, 1320)) daytime[n <= 4 ? 0 : n <= 10 ? 1 : 2]++;
  }
  checkMix(overnight, [0.79, 0.19, 0.02], 0.005);
  checkMix(daytime, [0.20, 0.75, 0.05], 0.01);
});

test('unrestricted daytime moves use the correct weights and high counts favour decreases', () => {
  for (const kind of ['normal', 'active']) {
    const moves = [0, 0, 0, 0];
    let high = 0, drops = 0;
    for (const days of sample) {
      const day = days[kind];
      for (let i = 540; i < 960; i++) {
        const prev = day[i - 1];
        const [min, max] = i < 720 ? [3, 10] : i < 839 ? [5, 12] : i === 839 ? [5, 10] : [1, 8];
        if (prev >= 10) { high++; if (day[i] < prev) drops++; }
        if (prev < 10 && prev >= min + 2 && prev <= max - 2) {
          moves[[1, -1, 2, -2].indexOf(day[i] - prev)]++;
        }
      }
    }
    assert(drops / high > 0.5);
    checkMix(moves, kind === 'active' ? [0.55, 0.30, 0.10, 0.05] : [0.40, 0.40, 0.10, 0.10], 0.01);
  }
});
