import type { AnimeMedia } from "./anilist.ts";

export function recommendationGenres(genres: string[]): string[] {
  const seen = new Set<string>();
  return genres.filter((genre) => {
    const normalized = genre.trim().toLocaleLowerCase();
    if (!normalized || seen.has(normalized)) return false;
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
      matches: new Set(item.genres
        .map((genre) => genre.trim().toLocaleLowerCase())
        .filter((genre) => selectedGenres.has(genre))).size,
    }))
    // Require the whole selected genre combination. A title matching only
    // Comedy must not be recommended for a Comedy + Hentai watch, for example.
    .filter(({ matches }) => matches === selectedGenres.size)
    .sort((a, b) => b.matches - a.matches || (b.item.score || 0) - (a.item.score || 0))
    .map(({ item }) => item);
}
