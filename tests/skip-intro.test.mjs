import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchIntroSkip } from '../src/lib/skip-times.ts';

const store = new Map();
Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  writable: true,
  value: {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
    clear: () => store.clear(),
  },
});

const originalFetch = globalThis.fetch;

test('parses the top-voted opening interval and caches it per episode', async t => {
  store.clear();
  let requests = 0;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => {
    requests++;
    return Response.json({
      found: true,
      results: [{
        interval: { startTime: 30, endTime: 150 },
        skipType: 'op',
        skipId: 'x',
        episodeLength: 1420,
      }],
    });
  };

  assert.deepEqual(await fetchIntroSkip(16498, 1), { start: 30, end: 150 });
  assert.deepEqual(await fetchIntroSkip(16498, 1), { start: 30, end: 150 });
  assert.equal(requests, 1, 'second lookup must come from the session cache');
});

test('returns null when nothing matches, without caching it', async t => {
  store.clear();
  let requests = 0;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => {
    requests++;
    return Response.json({ found: false, results: [] });
  };

  assert.equal(await fetchIntroSkip(1, 2), null, 'no verified intro means no skip window');
  assert.equal(store.size, 0);
  await fetchIntroSkip(1, 2);
  assert.equal(requests, 2, 'empty lookups retry on the next episode view');
});

test('a guessed window is never invented when the API is unreachable', async t => {
  store.clear();
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => {
    throw new Error('offline');
  };

  assert.equal(await fetchIntroSkip(1, 3), null);
  assert.equal(store.size, 0);
});

test('rejects invalid ids without touching the network', async t => {
  let requested = false;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => { requested = true; return Response.json({ found: false, results: [] }); };

  assert.equal(await fetchIntroSkip(0, 1), null);
  assert.equal(await fetchIntroSkip(-5, 1), null);
  assert.equal(await fetchIntroSkip(16498, 0), null);
  assert.equal(requested, false);
});
