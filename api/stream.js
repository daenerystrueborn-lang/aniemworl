// Server 3 resolver.
//
// Turns (title, episode) into a playable HLS URL by asking the sources that
// expose one directly instead of an iframe:
//
//   anizone  — server-rendered pages; the episode page embeds a
//              `vidstackPlayer(JSON.parse('…'))` blob holding a master.m3u8.
//   paradise — public JSON API for search/episodes, then a Next.js server
//              action that returns `"streamLink"`; their own m3u8 proxy wraps it.
//
// Runs as a Vercel function in production and through a dev middleware in
// `vite.config.ts`, so the browser never has to touch those origins (no CORS,
// no leaked referer, no ad scripts).
//
// The parsing helpers are exported so they can be tested against fixtures
// without network access — see tests/server3.test.mjs.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const ANIZONE = "https://anizone.to";
const PARADISE_API = "https://api.animeparadise.moe";
const PARADISE_SITE = "https://www.animeparadise.moe";
const PARADISE_STREAM = "https://stream.animeparadise.moe";
// Next.js server-action id; overridable because it changes when they redeploy.
const PARADISE_ACTION =
  process.env.PARADISE_NEXT_ACTION || "60edb8d72ddf7f3fdfbfc1303642e4829b0825ddef";

export const config = { maxDuration: 30 };

const REQUEST_TIMEOUT_MS = 6500;
const TOTAL_BUDGET_MS = 22000;

/* ── small helpers ─────────────────────────────────────────────── */

export function normalizeTitle(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** How well `candidate` matches any of the titles we already know for a show. */
export function scoreTitle(candidate, titles) {
  const c = normalizeTitle(candidate);
  if (!c) return 0;
  let best = 0;
  for (const raw of titles) {
    const t = normalizeTitle(raw);
    if (!t) continue;
    if (c === t) return 100;
    if (c.startsWith(t) || t.startsWith(c)) best = Math.max(best, 80);
    else if (c.includes(t) || t.includes(c)) best = Math.max(best, 65);
    else {
      const cw = new Set(c.split(" ").filter((w) => w.length > 2));
      const tw = t.split(" ").filter((w) => w.length > 2);
      if (tw.length) {
        let hit = 0;
        for (const word of tw) if (cw.has(word)) hit++;
        best = Math.max(best, Math.round((hit / tw.length) * 60));
      }
    }
  }
  return best;
}

export function pickBestMatch(items, titles, minimum = 55) {
  let best = null;
  let bestScore = 0;
  for (const item of items) {
    const score = scoreTitle(item?.title, titles);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return bestScore >= minimum ? best : null;
}

export function isStreamUrl(value) {
  // https only: the player page is https, so http manifests would be blocked as
  // mixed content and show up as a dead player instead of a failover.
  if (typeof value !== "string" || !/^https:\/\//i.test(value)) return false;
  return /\.m3u8(?:\?|#|$)/i.test(value);
}

/** Decode the body of a JS/JSON string literal without relying on JSON.parse. */
export function decodeJsStringLiteral(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === undefined) {
      out += "\\";
      break;
    }
    if (next === "u") {
      const hex = raw.slice(i + 1, i + 5);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
      } else {
        out += "u";
      }
      continue;
    }
    if (next === "n") out += "\n";
    else if (next === "t") out += "\t";
    else if (next === "r") out += "\r";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else out += next; // \\  \"  \/  \'
  }
  return out;
}

/**
 * Read every `JSON.parse('…')` (or `JSON.parse("…")`) literal in a page and
 * return the parsed values. Handles both escaped (`\/`, `\"`) and raw text,
 * because sites are inconsistent about it.
 */
export function extractJsonBlobs(html, marker = "JSON.parse(") {
  const blobs = [];
  let from = 0;
  while (from < html.length) {
    const at = html.indexOf(marker, from);
    if (at < 0) break;
    from = at + marker.length;
    let i = from;
    while (i < html.length && /\s/.test(html[i])) i++;
    const quote = html[i];
    if (quote !== "'" && quote !== '"') continue;
    i++;
    let raw = "";
    let closed = false;
    for (; i < html.length; i++) {
      const ch = html[i];
      if (ch === "\\") {
        raw += ch + (html[i + 1] ?? "");
        i++;
        continue;
      }
      if (ch === quote) {
        closed = true;
        break;
      }
      raw += ch;
    }
    if (!closed) continue;
    for (const candidate of [decodeJsStringLiteral(raw), raw]) {
      try {
        blobs.push(JSON.parse(candidate));
        break;
      } catch {
        /* try the next form */
      }
    }
  }
  return blobs;
}

/* ── AniZone ───────────────────────────────────────────────────── */

export function parseAniZoneSearch(html) {
  const items = [];
  const seen = new Set();
  const push = (slug, title, episodes, year) => {
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    items.push({ slug, title: String(title ?? "").trim(), episodes: episodes || null, year: year || null });
  };
  for (const blob of extractJsonBlobs(html)) {
    const rows = Array.isArray(blob) ? blob : [blob];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const slug = typeof row.slug === "string" ? row.slug.trim() : "";
      if (!slug) continue;
      push(slug, row.main_title ?? row.title, Number(row.episode_count) || null, Number(row.start_year) || null);
    }
  }
  if (!items.length) {
    // Last resort: plain links such as <a href="/anime/jnwmayks">Fool Night</a>
    const re = /href="\/anime\/([a-z0-9]{5,14})"[^>]*>\s*([^<>{}]{2,120}?)</gi;
    let m;
    while ((m = re.exec(html))) push(m[1], m[2].replace(/\s+/g, " "), null, null);
  }
  return items;
}

export function parseAniZoneEpisode(html) {
  let url = "";
  let chapters = null;
  for (const blob of extractJsonBlobs(html)) {
    if (!blob || typeof blob !== "object") continue;
    const src = typeof blob.src === "string" ? blob.src : "";
    if (isStreamUrl(src)) url = src;
    for (const value of Object.values(blob)) {
      if (typeof value === "string" && value.includes("chapters.vtt")) chapters = value;
    }
  }
  if (!url) {
    // Fallback: any m3u8 anywhere in the document once unescaped.
    const flat = html.replace(/\\+\//g, "/");
    const match = /https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/i.exec(flat);
    if (match) url = match[0];
  }
  if (!url) return null;
  return { url: url.replace(/\\+\//g, "/"), chapters: chapters ? chapters.replace(/\\+\//g, "/") : null };
}

/* ── AnimeParadise ─────────────────────────────────────────────── */

export function parseParadiseSearch(json) {
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows
    .filter((row) => row && typeof row === "object" && row._id)
    .map((row) => ({
      id: String(row._id),
      title: String(row.title ?? "").trim(),
      slug: typeof row.link === "string" ? row.link : String(row._id),
    }));
}

export function parseParadiseEpisodes(json) {
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows
    .filter((row) => row && typeof row === "object" && row.uid !== undefined)
    .map((row) => ({
      uid: String(row.uid),
      number: Number(row.number),
      origin: String(row.origin ?? ""),
    }));
}

export function extractStreamLink(text) {
  if (typeof text !== "string") return null;
  const escaped = /"streamLink":"([^"]+)"/.exec(text);
  const raw = escaped?.[1] ?? null;
  if (!raw) return null;
  const decoded = decodeJsStringLiteral(raw);
  return /^https?:\/\//i.test(decoded) ? decoded : null;
}

/* ── HTTP ──────────────────────────────────────────────────────── */

async function request(url, init, deadline) {
  const budget = Math.min(REQUEST_TIMEOUT_MS, Math.max(1200, deadline - Date.now()));
  if (budget <= 1200) throw new Error("timed-out");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), budget);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      redirect: "follow",
      cache: "no-store",
      headers: {
        "User-Agent": UA,
        "Accept-Language": "en-US,en;q=0.9",
        ...(init?.headers ?? {}),
      },
    });
    const text = await res.text();
    return { status: res.status, text };
  } finally {
    clearTimeout(timer);
  }
}

function looksChallenged(status, text) {
  if (status === 403 || status === 503) return true;
  return /just a moment|cf-chl|attention required|checking your browser|enable javascript and cookies/i.test(text.slice(0, 4000));
}

async function getJson(url, headers, deadline) {
  const { status, text } = await request(url, { headers: { Accept: "application/json", ...headers } }, deadline);
  if (status >= 400) throw new Error(`http-${status}`);
  try {
    return JSON.parse(text);
  } catch {
    // Some hosts prepend noise; take the first JSON value in the body.
    const start = text.search(/[[{]/);
    if (start < 0) throw new Error("invalid-json");
    return JSON.parse(text.slice(start));
  }
}

/* ── resolvers ─────────────────────────────────────────────────── */

export async function resolveAniZone(titles, episode, deadline = Date.now() + TOTAL_BUDGET_MS) {
  let reason = "no-match";
  for (const title of titles.slice(0, 2)) {
    let page;
    try {
      page = await request(
        `${ANIZONE}/anime?search=${encodeURIComponent(title).replace(/%20/g, "+")}`,
        { headers: { Accept: "text/html,application/xhtml+xml" } },
        deadline,
      );
    } catch (err) {
      reason = `search-${err?.message ?? "failed"}`;
      continue;
    }
    if (looksChallenged(page.status, page.text)) {
      reason = "challenge";
      continue;
    }
    if (page.status >= 400) {
      reason = `search-http-${page.status}`;
      continue;
    }
    const items = parseAniZoneSearch(page.text);
    if (!items.length) {
      reason = "search-empty";
      continue;
    }
    const match = pickBestMatch(items, titles);
    if (!match) {
      reason = "no-match";
      continue;
    }
    let episodePage;
    try {
      episodePage = await request(
        `${ANIZONE}/anime/${encodeURIComponent(match.slug)}/${episode}`,
        { headers: { Accept: "text/html,application/xhtml+xml", Referer: `${ANIZONE}/` } },
        deadline,
      );
    } catch (err) {
      reason = `episode-${err?.message ?? "failed"}`;
      continue;
    }
    if (looksChallenged(episodePage.status, episodePage.text)) {
      reason = "challenge";
      continue;
    }
    const stream = parseAniZoneEpisode(episodePage.text);
    if (!stream) {
      reason = "no-stream";
      continue;
    }
    return { provider: "anizone", url: stream.url, chapters: stream.chapters, title: match.title, slug: match.slug, episode };
  }
  return { error: reason };
}

export async function resolveParadise(titles, episode, deadline = Date.now() + TOTAL_BUDGET_MS) {
  let reason = "no-match";
  const headers = { Referer: `${PARADISE_SITE}/`, Origin: PARADISE_SITE };
  for (const title of titles.slice(0, 2)) {
    let search;
    try {
      search = await getJson(`${PARADISE_API}/search?q=${encodeURIComponent(title)}&v=1`, headers, deadline);
    } catch (err) {
      reason = `search-${err?.message ?? "failed"}`;
      continue;
    }
    const candidates = parseParadiseSearch(search);
    const match = pickBestMatch(candidates, titles);
    if (!match) {
      reason = "no-match";
      continue;
    }
    let episodes;
    try {
      episodes = await getJson(`${PARADISE_API}/anime/${encodeURIComponent(match.id)}/episode?v=1`, headers, deadline);
    } catch (err) {
      reason = `episodes-${err?.message ?? "failed"}`;
      continue;
    }
    const list = parseParadiseEpisodes(episodes);
    const target = list.find((item) => item.number === episode);
    if (!target) {
      reason = "no-episode";
      continue;
    }
    let action;
    try {
      action = await request(
        `${PARADISE_SITE}/watch/${encodeURIComponent(target.uid)}?origin=${encodeURIComponent(target.origin || match.id)}`,
        {
          method: "POST",
          headers: {
            ...headers,
            Accept: "text/x-component",
            "Content-Type": "text/plain;charset=UTF-8",
            "Next-Action": PARADISE_ACTION,
          },
          body: JSON.stringify([target.uid, target.origin || match.id]),
        },
        deadline,
      );
    } catch (err) {
      reason = `action-${err?.message ?? "failed"}`;
      continue;
    }
    const link = extractStreamLink(action.text);
    if (!link) {
      reason = action.status >= 400 ? `action-http-${action.status}` : "no-link";
      continue;
    }
    return {
      provider: "paradise",
      url: `${PARADISE_STREAM}/m3u8?url=${encodeURIComponent(link)}`,
      chapters: null,
      title: match.title,
      slug: match.slug,
      episode,
    };
  }
  return { error: reason };
}

/* ── handler ───────────────────────────────────────────────────── */

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  let url;
  try {
    url = new URL(req.url || "/", `https://${req.headers?.host || "localhost"}`);
  } catch {
    return send(res, 400, { ok: false, error: "Bad request" });
  }
  const titles = String(url.searchParams.get("titles") || url.searchParams.get("title") || "")
    .split("|")
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 3);
  const episode = Math.min(5000, Math.max(1, Math.trunc(Number(url.searchParams.get("ep")) || 1)));
  const requested = (url.searchParams.get("provider") || "auto").toLowerCase();
  if (!titles.length) return send(res, 400, { ok: false, error: "No title to search with" });

  const order =
    requested === "anizone" ? ["anizone"] : requested === "paradise" ? ["paradise"] : ["anizone", "paradise"];
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const tried = [];

  for (const provider of order) {
    const result =
      provider === "anizone"
        ? await resolveAniZone(titles, episode, deadline)
        : await resolveParadise(titles, episode, deadline);
    if (result?.url) {
      return send(res, 200, {
        ok: true,
        provider: result.provider,
        url: result.url,
        chapters: result.chapters ?? null,
        title: result.title ?? null,
        slug: result.slug ?? null,
        episode,
        tried,
      });
    }
    tried.push({ provider, reason: result?.error ?? "unknown" });
  }

  return send(res, 502, { ok: false, error: "No source returned a stream for this episode", tried });
}
