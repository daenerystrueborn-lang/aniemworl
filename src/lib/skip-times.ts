export interface IntroSkip {
  start: number;
  end: number;
}

const CACHE_PREFIX = "skip-intro-";

function readCache(key: string): IntroSkip | null {
  try {
    const cached = sessionStorage.getItem(key);
    if (!cached) return null;
    const parsed = JSON.parse(cached);
    if (
      parsed &&
      typeof parsed.start === "number" &&
      typeof parsed.end === "number" &&
      parsed.end > parsed.start
    ) {
      return { start: parsed.start, end: parsed.end };
    }
  } catch { /* storage unavailable or malformed entry */ }
  return null;
}

// Crowd-sourced opening windows come from AniSkip, keyed by MyAnimeList id.
// Returns verified times for this exact episode, or null when none exist —
// the Skip Intro button must only appear while an intro is really playing,
// never on a guessed schedule.
export async function fetchIntroSkip(
  malId: number,
  episodeNumber: number,
  signal?: AbortSignal,
): Promise<IntroSkip | null> {
  if (!Number.isSafeInteger(malId) || malId <= 0) return null;
  if (!Number.isSafeInteger(episodeNumber) || episodeNumber <= 0) return null;

  const key = `${CACHE_PREFIX}${malId}:${episodeNumber}`;
  const cached = readCache(key);
  if (cached) return cached;

  try {
    // episodeLength=0 keeps every submission and returns the top-voted one.
    const response = await fetch(
      `https://api.aniskip.com/v2/skip-times/${malId}/${episodeNumber}?types[]=op&episodeLength=0`,
      { signal },
    );
    if (!response.ok) return null;
    const json = await response.json();
    const results: { skipType?: string; type?: string; interval?: { startTime?: number; endTime?: number } }[] =
      Array.isArray(json?.results) ? json.results : [];
    const opening = results.find(
      (item) =>
        (item.skipType === "op" || item.type === "op") &&
        typeof item.interval?.startTime === "number" &&
        typeof item.interval?.endTime === "number",
    );
    const start = opening?.interval?.startTime;
    const end = opening?.interval?.endTime;
    if (typeof start !== "number" || typeof end !== "number" || end <= start) {
      return null;
    }
    const interval = { start, end };
    try { sessionStorage.setItem(key, JSON.stringify(interval)); } catch { /* storage unavailable */ }
    return interval;
  } catch {
    return null;
  }
}
