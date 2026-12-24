// The database clock and the recorded minutes of test activity are shared by all
// app instances. No per-tab or per-process random state participates in a reading.
const colombo = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo', hourCycle: 'h23', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit',
});

export function shopMinute(serverTime: number) {
  const parts = Object.fromEntries(colombo.formatToParts(serverTime).map(({ type, value }) => [type, value]));
  return { date: [parts.year, parts.month, parts.day].join('-'), minute: +parts.hour * 60 + +parts.minute };
}

function dailyRandom(date: string) {
  const day = Date.parse(date + 'T00:00:00Z') / 86400000;
  let state = Math.imul(day, 0x9e3779b1);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function limits(minute: number): [number, number] {
  if (minute < 480) return [minute < 440 ? 0 : 1, minute < 400 ? 2 : 3];
  if (minute < 540) {
    const rise = Math.floor((minute - 480) / 15);
    return [1 + rise, 4 + rise];
  }
  if (minute < 720) return [3, 10];
  // At 13:59 the next reading must be able to reach the afternoon cap of eight.
  if (minute < 840) return [5, minute === 839 ? 10 : 12];
  if (minute < 960) return [1, 8];
  if (minute < 1020) {
    const rise = Math.floor((minute - 960) / 15);
    return [2 + rise, 7 + rise];
  }
  if (minute < 1320) return [3, 12];
  const remaining = 1440 - minute;
  // Leave room for varied steps until the final minute, which ends at 0 or 1.
  if (remaining === 1) return [0, 1];
  return [Math.floor(remaining / 24), Math.max(2, Math.ceil(remaining / 10))];
}

const steps = [1, -1, 2, -2];
const normal = [40, 40, 10, 10];
const testing = [55, 30, 10, 5];
const high = [35, 45, 10, 10];
const testingHigh = [16, 64, 4, 16];

function nextReading(minute: number, previous: number, active: boolean, roll: number) {
  if (minute < 360) {
    // Conditional on not following another two, keep the overall rate close to 2%.
    if (previous !== 2 && roll < 0.02 / 0.98) return 2;
    return roll >= 0.81 ? 1 : 0;
  }

  const [min, max] = limits(minute);
  // Counter the test boost at 10+ so a long session doesn't stay at the ceiling.
  const weights = previous >= 10 ? (active ? testingHigh : high) : (active ? testing : normal);
  const chances = steps.map((step, i) => {
    const value = previous + step;
    if (value < min || value > max) return 0;
    // Soft evening limits, calibrated against the 09:00–22:00 mix of 20/75/5.
    // Preserve the tester's original movement weights wherever a step is legal.
    if (!active && minute >= 1020 && minute < 1320) {
      if (value < 5) return weights[i] * 0.87;
      if (value > 10) return weights[i] * 0.55;
    }
    return weights[i];
  });
  let draw = roll * chances.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < steps.length; i++) {
    draw -= chances[i];
    if (draw < 0) return previous + steps[i];
  }
  throw new Error('No valid visitor transition at minute ' + minute);
}

export function simulateDay(date: string, activeMinutes: number[] = []) {
  const random = dailyRandom(date);
  const active = new Set(activeMinutes);
  const readings: number[] = [];
  for (let minute = 0; minute < 1440; minute++) {
    const previous = readings[minute - 1] ?? 0;
    readings.push(nextReading(minute, previous, active.has(minute), random()));
  }
  return readings;
}
