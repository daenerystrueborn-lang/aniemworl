// VidSrc is a plain embed keyed by TMDB or IMDb id — no scraping, no proxy, so
// it plays wherever the visitor's own browser can reach it. The only work is
// mapping an AniList entry onto a TMDB title, which the site already has a
// public key for (src/lib/tmdb.ts uses the same one).
//
// Docs: https://vidsrc.tw/vidsrc/docs/
//   movie : /embed/movie/{tmdbId}
//   tv    : /embed/tv/{tmdbId}/{season}/{episode}
//   picker: /embed/tv/{tmdbId}   (their own season/episode picker + resume)

import { normalizeTitle } from "./mirudl.ts";

const TMDB_KEY = "b61a2144fe43b143498fc39948320d99";
const TMDB_BASE = "https://api.themoviedb.org/3";

/** Any of these serve identical content; mirrors are useful when one is blocked. */
export const VIDSRC_HOSTS = ["vidsrc.tw", "vidsrc.sh", "vidsrc.icu"] as const;

/**
 * VidPlus is the AniList-native sibling of VidSrc, so an anime needs no TMDB
 * lookup at all. Documented at https://github.com/vidbox1/vidplus
 */
export const VIDPLUS_HOSTS = ["player.vidplus.to", "vidplus.to"] as const;

/**
 * VidBox is the same project's browse front end, and it keys anime off the
 * AniList id too: /anime/{id} is the show page, /watch/anime/{id}?ep={n} is the
 * episode page. There is no /embed route — the player is mounted client-side.
 */
export const VIDBOX_HOSTS = ["vidbox.ac"] as const;

/** AniList-keyed episode page, which is what we can actually reach. */
export function buildVidBoxUrl(host: string, anilistId: number, episode: number): string {
  const name = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return `https://${name}/watch/anime/${anilistId}?ep=${episode}`;
}

export interface VidSrcTarget {
  tmdbId: number;
  mediaType: "movie" | "tv";
  title: string;
  season: number | null;
  episode: number | null;
}

/** "Season 2", "2nd Season", "Part 2", "Cour 2", "S2" → 2 */
export function parseSeasonFromTitle(titles: string[]): number | null {
  for (const raw of titles) {
    const title = String(raw ?? "").toLowerCase();
    if (!title) continue;
    const patterns = [
      /(?:season|part|cour)\s*(\d{1,2})\b/,
      /\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/,
      /\bs(\d{1,2})\b/,
    ];
    for (const pattern of patterns) {
      const match = pattern.exec(title);
      if (!match) continue;
      const value = Number(match[1]);
      if (Number.isFinite(value) && value >= 1 && value <= 50) return value;
    }
  }
  return null;
}

/** Which TMDB season holds `episode` when the entry maps onto one season. */
export function pickSeasonForEpisode(
  seasons: { seasonNumber: number; episodeCount: number }[],
  episode: number,
  preferred: number | null,
): { season: number | null; reason: string } {
  const real = seasons.filter((season) => season.seasonNumber > 0 && season.episodeCount > 0);
  if (preferred && real.some((season) => season.seasonNumber === preferred)) {
    return { season: preferred, reason: "from title" };
  }
  if (real.length === 1) return { season: real[0].seasonNumber, reason: "only season" };
  if (!real.length) return { season: null, reason: "no seasons listed" };
  // Several seasons and no season in the title: guessing would play the wrong
  // episode, so let VidSrc's own picker handle it.
  return { season: null, reason: `ambiguous (${real.length} seasons)` };
}

export function buildVidSrcUrl(host: string, target: VidSrcTarget): string {
  const name = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (target.mediaType === "movie") return `https://${name}/embed/movie/${target.tmdbId}`;
  const base = `https://${name}/embed/tv/${target.tmdbId}`;
  if (!target.season || !target.episode) return `${base}?autonext=1`;
  return `${base}/${target.season}/${target.episode}?autonext=1`;
}

/**
 * AniList-keyed embed: /embed/anime/{anilistId}/{episode}?dub=true|false
 * Unlike VidSrc this never needs a TMDB match, which is why it is the fallback
 * whenever a title has no TMDB equivalent.
 */
export function buildVidPlusUrl(host: string, anilistId: number, episode: number, dub: boolean): string {
  const name = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const params = new URLSearchParams({ dub: dub ? "true" : "false", autoplay: "true", autonext: "true" });
  return `https://${name}/embed/anime/${anilistId}/${episode}?${params.toString()}`;
}

async function tmdb(path: string, params: Record<string, string> = {}): Promise<any> {
  const search = new URLSearchParams({ api_key: TMDB_KEY, ...params });
  let response: Response;
  try {
    response = await fetch(`${TMDB_BASE}${path}?${search.toString()}`);
  } catch {
    throw new Error("Could not reach TMDB to look this title up");
  }
  if (!response.ok) throw new Error(`TMDB returned HTTP ${response.status}`);
  return response.json();
}

function scoreTmdbResult(result: any, titles: string[]): number {
  const candidate = normalizeTitle(result?.title ?? result?.name ?? "");
  if (!candidate) return 0;
  let best = 0;
  for (const raw of titles) {
    const wanted = normalizeTitle(raw);
    if (!wanted) continue;
    if (candidate === wanted) return 100;
    if (candidate.startsWith(wanted)) best = Math.max(best, 80);
    else if (wanted.startsWith(candidate)) best = Math.max(best, 70);
    else if (candidate.includes(wanted) || wanted.includes(candidate)) best = Math.max(best, 60);
  }
  return best;
}

export function pickTmdbMatch<T extends { title?: string; name?: string }>(
  results: T[],
  titles: string[],
): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const result of results) {
    const score = scoreTmdbResult(result, titles);
    if (score > bestScore) {
      bestScore = score;
      best = result;
    }
  }
  return bestScore >= 60 ? best : null;
}

/**
 * Resolve an AniList entry to something VidSrc understands.
 * `mediaType` comes from the AniList format (MOVIE / one-episode entries).
 */
export async function findVidSrcTarget({
  titles,
  episode,
  mediaType,
  signal,
}: {
  titles: string[];
  episode: number;
  mediaType: "movie" | "tv";
  signal?: AbortSignal;
}): Promise<VidSrcTarget> {
  const clean = [...new Set(titles.map((title) => title.trim()).filter(Boolean))].slice(0, 3);
  if (!clean.length) throw new Error("This title has no name to search by");
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");

  const results: any[] = [];
  for (const query of clean) {
    const data = await tmdb(`/search/${mediaType}`, { query, include_adult: "false" });
    results.push(...(Array.isArray(data.results) ? data.results : []));
    if (pickTmdbMatch(results, clean)) break; // a strong hit on an earlier title wins
  }

  const match = pickTmdbMatch(results, clean) as any;
  if (!match?.id) throw new Error("VidSrc has no TMDB match for this title yet");

  const title = String(match.title ?? match.name ?? clean[0]);
  if (mediaType === "movie") {
    return { tmdbId: Number(match.id), mediaType: "movie", title, season: null, episode: null };
  }

  let seasons: { seasonNumber: number; episodeCount: number }[] = [];
  try {
    const details = await tmdb(`/tv/${match.id}`);
    seasons = (details?.seasons ?? []).map((season: any) => ({
      seasonNumber: Number(season.season_number) || 0,
      episodeCount: Number(season.episode_count) || 0,
    }));
  } catch {
    // Season metadata is a nicety; the picker URL works without it.
  }

  const choice = pickSeasonForEpisode(seasons, episode, parseSeasonFromTitle(clean));
  return {
    tmdbId: Number(match.id),
    mediaType: "tv",
    title,
    season: choice.season,
    episode: choice.season ? episode : null,
  };
}
