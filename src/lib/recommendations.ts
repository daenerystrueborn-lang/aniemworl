import type { AnimeMedia } from "./anilist.ts";

// Hentai is a content rating/category, not a useful safe discovery genre.
// Keep the recommendation rows suitable for general browsing and use the
// non-explicit genres attached to the watched title instead.
const EXCLUDED_RECOMMENDATION_GENRES = new Set(["hentai"]);

export function recommendationGenres(genres: string[]): string[] {
  const seen = new Set<string>();
  return genres.filter((genre) => {
    const normalized = genre.trim().toLocaleLowerCase();
    if (!normalized || EXCLUDED_RECOMMENDATION_GENRES.has(normalized) || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  }).slice(0, 2);
}

export function filterAndRankRecommendations(
  resultPages: AnimeMedia[][],
  genres: string[],
  excludedIds: Iterable<number>,
): AnimeMedia[] {
  const selectedGenres = new Set(genres.map((genre) => genre.trim().toLocaleLowerCase()));
  const excluded = new Set(excludedIds);
  const unique = new Map<number, AnimeMedia>();

  for (const page of resultPages) {
    for (const item of page) {
      if (item.id && !excluded.has(item.id) && !unique.has(item.id)) unique.set(item.id, item);
    }
  }

  return [...unique.values()]
    .map((item) => ({
      item,
      matches: item.genres.filter((genre) => selectedGenres.has(genre.trim().toLocaleLowerCase())).length,
    }))
    // Be defensive: never show a title unless its metadata confirms the
    // requested genre, even if an upstream query returns loose results.
    .filter(({ matches }) => matches > 0)
    .sort((a, b) => b.matches - a.matches || (b.item.score || 0) - (a.item.score || 0))
    .map(({ item }) => item);
}
