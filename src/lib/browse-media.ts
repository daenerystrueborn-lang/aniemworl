import { searchAnime, fetchTrending } from "./anilist.ts";
import type { BrowseFilters } from "./browse-filters.ts";
export async function browseMedia(filters: BrowseFilters) {
  if (
    filters.q.trim() ||
    filters.genre ||
    filters.year ||
    filters.status ||
    filters.format
  ) {
    return (
      await searchAnime({
        q: filters.q,
        genre: filters.genre || null,
        type: filters.type,
        year: filters.year ? Number(filters.year) : null,
        status: filters.status || null,
        format: filters.format || null,
        perPage: 24,
      })
    ).data;
  }
  return (await fetchTrending({ type: filters.type, perPage: 24 })).data;
}
