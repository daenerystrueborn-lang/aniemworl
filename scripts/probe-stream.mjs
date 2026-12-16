#!/usr/bin/env node
// Checks Server 3 against the live sources.
//
//   node scripts/probe-stream.mjs "Fool Night" 1
//   node scripts/probe-stream.mjs "One Piece" 3 paradise
//   node scripts/probe-stream.mjs "Frieren" 1 anizone
//
// Prints what each provider returned, so a blocked/solved upstream is obvious
// without opening DevTools. Uses the same code the deployed endpoint runs.

import { DEFAULT_ORDER, PROVIDERS } from "../api/stream.js";

const [, , title, episodeArg, providerArg] = process.argv;

if (!title) {
  console.error('usage: node scripts/probe-stream.mjs "<title>" <episode> [anizone|paradise]');
  process.exit(2);
}

const episode = Math.max(1, Math.trunc(Number(episodeArg) || 1));
const track = "sub";
const anilistId = Number(process.env.ANILIST_ID) || null;
const wanted = (providerArg || "auto").toLowerCase();
const titles = [title];
const deadline = Date.now() + 25000;

const names = wanted === "auto" ? DEFAULT_ORDER : wanted.split(",");
const providers = names.filter((name) => PROVIDERS[name]).map((name) => [name, PROVIDERS[name].resolve]);

let ok = false;
for (const [name, resolve] of providers) {
  const started = Date.now();
  let result;
  try {
    result = await resolve({ titles, episode, track, anilistId, deadline });
  } catch (error) {
    result = { error: error instanceof Error ? error.message : String(error) };
  }
  const ms = Date.now() - started;
  if (result?.url) {
    ok = true;
    console.log(`✅ ${name} (${ms} ms)`);
    console.log(`   title    ${result.title}`);
    console.log(`   slug     ${result.slug}`);
    console.log(`   url      ${result.url}`);
    if (result.referer) console.log(`   referer  ${result.referer} (needs /api/hls)`);
    if (result.chapters) console.log(`   chapters ${result.chapters}`);
  } else {
    console.log(`❌ ${name} (${ms} ms) — ${result?.error ?? "unknown"}`);
  }
}

console.log(ok ? "\nServer 3 can resolve this episode." : "\nNo provider resolved it; the player will fall back to Server 2.");
process.exit(ok ? 0 : 1);
