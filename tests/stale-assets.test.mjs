import test from "node:test";
import assert from "node:assert/strict";
import {
  ASSET_RELOAD_COOLDOWN_MS,
  ASSET_RELOAD_MARKER,
  ASSET_RELOAD_PARAM,
  describeError,
  importRouteWithRetry,
  isStaleAssetError,
  reloadForFreshAssets,
  shouldAttemptReload,
} from "../src/lib/lazy-with-retry.ts";

// Browser wordings observed when a hashed route chunk is missing after a deploy.
const staleMessages = [
  "Failed to fetch dynamically imported module: https://site.test/assets/watch-CwucUnGl.js",
  "Importing a module script failed.",
  "error loading dynamically imported module: https://site.test/assets/home-CDKOSSFO.js",
  "ChunkLoadError: Loading chunk watch failed.",
  "Loading chunk 42 failed.",
];

test("stale route-file failures are recognised across browsers", () => {
  for (const message of staleMessages) {
    assert.equal(isStaleAssetError(new Error(message)), true, message);
    assert.equal(isStaleAssetError(message), true, message);
  }
  assert.equal(isStaleAssetError(new TypeError("Cannot read properties of undefined (reading 'length')")), false);
  assert.equal(isStaleAssetError(new Error("AniList error: 429")), false);
  assert.equal(isStaleAssetError(undefined), false);
});

test("error details keep a readable message for the error page", () => {
  assert.equal(describeError(new TypeError("boom")), "TypeError: boom");
  assert.equal(describeError(new Error("")), "Error");
  assert.equal(describeError(undefined), "Unknown error");
});

test("a transient route import failure is retried and then succeeds", async () => {
  let calls = 0;
  const module = await importRouteWithRetry(async () => {
    calls += 1;
    if (calls < 3) throw new TypeError("Failed to fetch dynamically imported module: /assets/watch-1.js");
    return { default: () => null };
  }, 2);
  assert.equal(calls, 3);
  assert.equal(typeof module.default, "function");
});

test("an ordinary render-time error is not retried and surfaces immediately", async () => {
  let calls = 0;
  await assert.rejects(
    importRouteWithRetry(async () => {
      calls += 1;
      throw new Error("Unexpected token");
    }, 2),
    /Unexpected token/,
  );
  assert.equal(calls, 1);
});

test("a persistently missing route file fails after the retry budget", async () => {
  let calls = 0;
  await assert.rejects(
    importRouteWithRetry(async () => {
      calls += 1;
      throw new Error("Failed to fetch dynamically imported module: /assets/watch-1.js");
    }, 1),
    /dynamically imported module/,
  );
  assert.equal(calls, 2);
});

test("a stale deploy reloads once with a cache-busting marker and then stops", () => {
  const store = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  let replaced = null;
  globalThis.window = {
    location: {
      href: "https://site.test/watch/14719?ep=2",
      replace: (url) => {
        replaced = url;
      },
      reload() {
        throw new Error("reload should not be used when replace is available");
      },
    },
  };
  try {
    assert.equal(reloadForFreshAssets(), true);
    assert.ok(replaced, "the page reloads to fetch fresh HTML");
    const url = new URL(replaced);
    assert.equal(url.pathname, "/watch/14719");
    assert.equal(url.searchParams.get("ep"), "2");
    assert.match(url.searchParams.get(ASSET_RELOAD_PARAM), /^\d+$/);
    assert.ok(store.get(ASSET_RELOAD_MARKER), "the attempt is remembered for this tab");

    replaced = null;
    assert.equal(reloadForFreshAssets(), false, "a second automatic reload would loop");
    assert.equal(replaced, null);
  } finally {
    delete globalThis.window;
    delete globalThis.sessionStorage;
  }
});

test("a new deploy later in the same tab is still allowed to self-heal", () => {
  const marker = String(1_000_000);
  assert.equal(shouldAttemptReload(null), true, "first failure reloads");
  assert.equal(shouldAttemptReload(marker, 1_000_000 + 1_000), false, "no reload loop");
  assert.equal(
    shouldAttemptReload(marker, 1_000_000 + ASSET_RELOAD_COOLDOWN_MS + 1),
    true,
    "the next deploy gets its own recovery attempt",
  );
  assert.equal(shouldAttemptReload("not-a-time", 9_999_999), false, "corrupt markers do not loop");
});
