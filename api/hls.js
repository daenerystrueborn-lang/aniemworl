// Playlist proxy for sources whose CDN insists on a `Referer` header.
//
// A browser cannot set Referer on a media request, so a manifest locked to
// `https://gotaku.to/` would simply 403 in the player. This endpoint fetches
// the manifest with that header, rewrites every URI inside it to point back
// here, and returns text.
//
// Only playlists are proxied — video segments are rewritten to their direct
// CDN URLs, so no video bytes flow through a serverless function.
//
//   GET /api/hls?u=<encoded playlist URL>&r=<encoded referer origin>
//
// Requests are restricted to hosts owned by the sites we resolve, so this
// cannot be used as an open proxy.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export const config = { maxDuration: 20 };

// Referer we are willing to send → hosts we are willing to fetch.
const ALLOWED = {
  "https://gotaku.to/": ["gotaku.to", "gotakuplay.nl"],
  "https://anime.nexus/": ["anime.nexus", "xin-cdn.xyz"],
  "https://anizone.to/": ["anizone.to", "xin-cdn.xyz"],
  "https://www.animeparadise.moe/": ["animeparadise.moe"],
};
const EXTRA_HOSTS = String(process.env.HLS_ALLOW_HOSTS || "")
  .split(",")
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

function hostAllowed(host, referer) {
  const suffixes = [...(ALLOWED[referer] ?? []), ...EXTRA_HOSTS];
  const name = host.toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name) || name.includes(":")) return false; // no IP literals
  return suffixes.some((suffix) => name === suffix || name.endsWith(`.${suffix}`));
}

/** Rewrite every URI in a playlist so it comes back through this endpoint. */
export function rewritePlaylist(text, baseUrl, referer) {
  const encode = (raw) => {
    const absolute = new URL(raw, baseUrl).href;
    return `/api/hls?u=${encodeURIComponent(absolute)}&r=${encodeURIComponent(referer)}`;
  };
  return text
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) {
        // #EXT-X-KEY / #EXT-X-MAP / #EXT-X-MEDIA carry their own URIs.
        return line.replace(/URI="([^"]+)"/g, (_match, uri) => `URI="${encode(uri)}"`);
      }
      return encode(trimmed);
    })
    .join("\n");
}

export default async function handler(req, res) {
  let url;
  try {
    url = new URL(req.url || "/", `https://${req.headers?.host || "localhost"}`);
  } catch {
    return fail(res, 400, "Bad request");
  }
  const target = url.searchParams.get("u") || "";
  const referer = url.searchParams.get("r") || "";

  if (!/^https:\/\//i.test(target)) return fail(res, 400, "Only https playlists can be proxied");
  if (!ALLOWED[referer] && !EXTRA_HOSTS.length) return fail(res, 400, "Unknown referer");

  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return fail(res, 400, "Invalid playlist URL");
  }
  if (!hostAllowed(parsed.hostname, referer)) return fail(res, 403, "Host is not allowlisted");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(parsed.href, {
      signal: controller.signal,
      redirect: "follow",
      cache: "no-store",
      headers: {
        "User-Agent": UA,
        Accept: "application/vnd.apple.mpegurl,application/x-mpegurl,*/*",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: referer,
      },
    });
    const body = await upstream.text();

    if (!upstream.ok) return fail(res, 502, `Upstream returned ${upstream.status}`);
    if (!body.trimStart().startsWith("#EXTM3U")) return fail(res, 415, "Upstream did not return a playlist");

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=20, stale-while-revalidate=40");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.end(rewritePlaylist(body, upstream.url || parsed.href, referer));
  } catch (error) {
    return fail(res, 504, error instanceof Error && error.name === "AbortError" ? "Upstream timed out" : "Upstream failed");
  } finally {
    clearTimeout(timer);
  }
}

function fail(res, status, error) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify({ ok: false, error }));
}
