import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { Script } from 'node:vm';

const script = new Script(readFileSync(new URL('../public/live.js', import.meta.url), 'utf8'));

function openTab(fetch, locks) {
  const badge = {
    hidden: true,
    replaceChildren(total, breakdown) { Object.assign(this, { total, breakdown }); },
  };
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: () => badge,
    createElement: tagName => ({ tagName, hidden: false, textContent: '' }),
  });
  const window = new EventTarget();
  const timers = [];
  script.runInNewContext({
    document, window, fetch, navigator: { locks }, AbortSignal,
    setInterval(fn, ms) { timers.push({ fn, ms }); },
  });
  return { badge, document, window, timers };
}

function expectCombined(badge, count, simulated) {
  assert.equal(badge.hidden, false);
  assert.equal(badge.total.textContent, `${count + simulated} total`);
  assert.equal(badge.breakdown.hidden, false);
  assert.equal(badge.breakdown.textContent.replace(/\s+/g, ' '), `${count} live + ${simulated} simulated`);
}

function expectLive(badge, count) {
  assert.equal(badge.hidden, false);
  assert.equal(badge.total.textContent, `${count} Live`);
  assert.equal(badge.breakdown.hidden, true);
}

test('the combined badge labels live and simulated counts separately without capping the total', async () => {
  const requests = [];
  const tab = openTab(async (url, options) => {
    requests.push({ url, ...options });
    return Response.json({ count: 24, simulated: 12 });
  });
  await flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/live');
  assert.equal(requests[0].method, 'POST');
  assert.equal(requests[0].headers['X-Storefront'], 'live');
  expectCombined(tab.badge, 24, 12);
});

test('missing or invalid simulations fall back to live only, while zero is valid', async () => {
  let simulated = 1;
  const { badge, timers } = openTab(async () => Response.json({ count: 24, simulated }));
  await flush();
  expectCombined(badge, 24, 1);
  for (const invalid of [undefined, null, -1, 0.5, 13, '3']) {
    simulated = invalid;
    timers[0].fn();
    await flush();
    expectLive(badge, 24);
  }
  simulated = 0;
  timers[0].fn();
  await flush();
  expectCombined(badge, 24, 0);
});

test('two simultaneous tabs and a refresh share one cookie bootstrap', async () => {
  const queues = new Map();
  const locks = {
    request(key, run) {
      const next = (queues.get(key) ?? Promise.resolve()).then(run);
      queues.set(key, next);
      return next;
    },
  };
  let cookiesIssued = 0;
  async function fetch() {
    if (cookiesIssued) return Response.json({ count: cookiesIssued, simulated: 7 });
    // Simulate a response in flight before the cookie reaches the browser.
    await Promise.resolve();
    cookiesIssued++;
    return new Response(null, { status: 204 });
  }
  const tabs = [openTab(fetch, locks), openTab(fetch, locks)];
  await flush();
  tabs.push(openTab(fetch, locks));
  await flush();
  assert.equal(cookiesIssued, 1);
  for (const { badge } of tabs) expectCombined(badge, 1, 7);
});

test('hidden tabs keep a 15-second heartbeat and overlapping refreshes are skipped', async () => {
  let calls = 0;
  let finish;
  const { timers, document, window, badge } = openTab(() => {
    calls++;
    return new Promise(resolve => { finish = resolve; });
  });
  assert.equal(timers[0].ms, 15000);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  timers[0].fn();
  assert.equal(calls, 1);
  finish(Response.json({ count: 2 }));
  await flush();
  timers[0].fn();
  assert.equal(calls, 2);
  finish(Response.json({ count: 3 }));
  await flush();
  document.hidden = false;
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  assert.equal(calls, 3);
  finish(Response.json({ count: 4 }));
  await flush();
  expectLive(badge, 4);
});

test('blocked cookies stop at one retry without inventing a visitor', async () => {
  let calls = 0;
  const { badge } = openTab(async () => {
    calls++;
    return new Response(null, { status: 204 });
  });
  await flush();
  assert.equal(calls, 2);
  assert.equal(badge.hidden, true);
});

test('a failing heartbeat hides stale data and a later heartbeat recovers', async () => {
  const replies = [
    Response.json({ count: 3 }),
    new Response(null, { status: 503 }),
    Response.json({ count: -1 }),
    new Error('offline'),
    Response.json({ count: 4 }),
  ];
  const { badge, timers } = openTab(async () => {
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return reply;
  });
  await flush();
  expectLive(badge, 3);
  for (const hidden of [true, true, true, false]) {
    timers[0].fn();
    await flush();
    assert.equal(badge.hidden, hidden);
  }
  expectLive(badge, 4);
});
