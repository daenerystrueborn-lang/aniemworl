import test from "node:test";
import assert from "node:assert/strict";
import {
  EMBED_ALLOW,
  EMBED_SHIELD_KEY,
  EMBED_UNLOCK_MS,
  parseEmbedShield,
  readEmbedShield,
  saveEmbedShield,
} from "../src/lib/embed-shield.ts";

test("embeds keep the permissions they need to play", () => {
  for (const permission of ["autoplay", "fullscreen", "picture-in-picture", "encrypted-media"]) {
    assert.match(EMBED_ALLOW, new RegExp(permission.replace(/-/g, "\\-")));
  }
});

test("the ad shield defaults to on and only an explicit opt-out turns it off", () => {
  assert.equal(parseEmbedShield(null), true);
  assert.equal(parseEmbedShield("on"), true);
  assert.equal(parseEmbedShield("off"), false);
});

test("the shield preference survives a page load and falls back to on without storage", () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
  try {
    assert.equal(readEmbedShield(), true);
    assert.equal(saveEmbedShield(false), true);
    assert.equal(store.get(EMBED_SHIELD_KEY), "off");
    assert.equal(readEmbedShield(), false);
  } finally {
    delete globalThis.localStorage;
  }
  assert.equal(readEmbedShield(), true);
  assert.equal(saveEmbedShield(true), false);
  assert.equal(EMBED_UNLOCK_MS, 20_000);
});
