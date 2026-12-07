import { searchAnime } from "./anilist.ts";
import type { BrowseFilters } from "./browse-filters.ts";

export const BROWSE_PAGE_SIZE = 24;

export async function browseMedia(filters: BrowseFilters) {
  const isManga = filters.type === "MANGA";
  const result = await searchAnime({
    q: filters.q,
    type: filters.type,
    genre: filters.genre || null,
    tag: filters.tag || null,
    year: filters.year ? Number(filters.year) : null,
    // Seasons and episode counts only exist for anime.
    season: isManga ? null : filters.season || null,
    status: filters.status || null,
    format: filters.format || null,
    minScore: filters.rating ? Number(filters.rating) : null,
    episodes: isManga ? null : filters.episodes || null,
    sort: filters.sort || (filters.q.trim() ? null : "TRENDING_DESC"),
    page: filters.page,
    perPage: BROWSE_PAGE_SIZE,
  });
  return { items: result.data, hasNextPage: result.hasNextPage };
}
