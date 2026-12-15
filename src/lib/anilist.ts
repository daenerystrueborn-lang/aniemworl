import type { PartialReleaseDate } from "./release.ts";
import { collectSeasonChain, labelSeasons, type SeasonMedia } from "./anime-seasons.ts";
import {
  SEASONS,
  SORTS,
  TAG_GENRES,
  latestSeasonYear,
} from "./browse-filters.ts";
import {
  addMediaToGraph,
  addPlaceholders,
  collapseByFranchise,
  createFranchiseGraph,
  dedupeRankings,
  isMovieFormat,
  unexpandedIds,
} from "./rankings.ts";

// Direct-to-AniList client. Runs entirely in the browser — no backend needed.
// AniList's GraphQL API (https://graphql.anilist.co) sends CORS headers that
// allow browser fetches, so trending/rankings/search/details/characters can
// all live here and keep working even if the VPS/backend is offline.
//
// Streaming-related stuff (episode sources, mangapill, novelfire, auth,
// uploads) still needs the real backend — those still go through apiUrl()
// in lib/api.ts, unchanged.

const ANILIST_URL = "https://graphql.anilist.co";

async function anilistQuery<T = any>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`AniList error: ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors[0]?.message || "AniList query error");
  }
  return json;
}

export interface TitleCandidate { id: number; titles: string[]; format: string; year: number | null }

export async function searchAnimeTitles(search: string): Promise<TitleCandidate[]> {
  const json = await anilistQuery(`query ($search: String) {
    Page(perPage: 50) { media(search: $search, type: ANIME, sort: SEARCH_MATCH, isAdult: false) {
      id title { english romaji native } synonyms format seasonYear
    } }
  }`, { search });
  return (json.data?.Page?.media ?? []).map((item: any) => ({
    id: item.id, titles: [...new Set([item.title?.english, item.title?.romaji, item.title?.native, ...(item.synonyms || [])].filter((value): value is string => typeof value === "string" && !!value))],
    format: item.format || "", year: item.seasonYear ?? null,
  }));
}

const MEDIA_FIELDS = `
  id
  isAdult
  title { romaji english native }
  coverImage { large extraLarge }
  bannerImage
  genres
  averageScore
  format
  episodes
  chapters
  seasonYear
  status
  startDate { year month day }
  description(asHtml: false)
  popularity
`;

export interface AnimeMedia {
  id: number;
  isAdult: boolean;
  title: string;
  cover: string;
  banner: string;
  genres: string[];
  score: number | null;
  format: string;
  episodes: number | null;
  chapters: number | null;
  year: number | null;
  description: string;
  popularity: number;
  status: string;
  startDate: PartialReleaseDate | null;
}

function mapMedia(m: Record<string, any>): AnimeMedia {
  return {
    id: m.id,
    isAdult: m.isAdult === true,
    title: m.title?.english || m.title?.romaji || m.title?.native || "Unknown",
    cover: m.coverImage?.extraLarge || m.coverImage?.large || "",
    banner: m.bannerImage || "",
    genres: m.genres || [],
    score: m.averageScore ?? null,
    format: m.format || "",
    episodes: m.episodes ?? null,
    chapters: m.chapters ?? null,
    year: m.startDate?.year ?? m.seasonYear ?? null,
    status: m.status || "",
    startDate: m.startDate ?? null,
    description: m.description || "",
    popularity: m.popularity ?? 0,
  };
}

export type MediaType = "ANIME" | "MANGA";

// Some browse categories are AniList tags, not top-level genres.
function addCategoryFilter(
  category: string | null,
  varDefs: string[],
  filters: string[],
  variables: Record<string, unknown>,
) {
  if (!category) return;
  const field = TAG_GENRES.has(category) ? "tag" : "genre";
  varDefs.push(`$${field}: String`);
  filters.push(`${field}: $${field}`);
  variables[field] = category;
}

// ── /anime/trending ─────────────────────────────────────────────
export async function fetchTrending(opts: {
  type?: MediaType;
  perPage?: number;
  format?: string | null;
  status?: string | null;
  genre?: string | null;
} = {}): Promise<{ data: AnimeMedia[] }> {
  const type = opts.type === "MANGA" ? "MANGA" : "ANIME";
  const perPage = Math.min(opts.perPage || 10, 50);
  const { format = null, status = null, genre = null } = opts;

  const varDefs: string[] = ["$type: MediaType", "$perPage: Int"];
  const includeAdult = type === "ANIME" && genre?.toLocaleLowerCase() === "hentai";
  const filters: string[] = ["type: $type", "sort: TRENDING_DESC", `isAdult: ${includeAdult}`];
  const variables: Record<string, unknown> = { type, perPage };

  if (format) { varDefs.push("$format: MediaFormat"); filters.push("format: $format"); variables.format = format; }
  if (status) { varDefs.push("$status: MediaStatus"); filters.push("status: $status"); variables.status = status; }
  addCategoryFilter(genre, varDefs, filters, variables);

  const query = `
    query (${varDefs.join(", ")}) {
      Page(perPage: $perPage) {
        media(${filters.join(", ")}) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `;

  const json = await anilistQuery(query, variables);
  return { data: (json.data?.Page?.media ?? []).map(mapMedia) };
}

// Most anticipated upcoming titles, ranked by audience popularity.
export async function fetchAnticipatedAnime(): Promise<AnimeMedia[]> {
  const json = await anilistQuery(`
    query {
      Page(perPage: 16) {
        media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `, {});
  return (json.data?.Page?.media ?? []).map(mapMedia);
}

// ── /anime/rankings ──────────────────────────────────────────────
// AniList lists every season, part and movie as its own entry. Rankings
// collapse those into one row per show, named after the first entry of its
// relation chain ("Gintama Season 3" and "Gintama: THE VERY FINAL" both
// become "Gintama"), and keep movies out of the series list.
const RELATION_LOOKUP_QUERY = `
  query ($ids: [Int]) {
    Page(perPage: 50) {
      media(id_in: $ids, type: ANIME) {
        id title { english romaji }
        relations { edges { relationType node { id type } } }
      }
    }
  }
`;

// A second page is fetched when the first collapses to too few shows.
const MAX_RANKING_PAGES = 2;
const RANKING_TARGET_ROWS = 40;
// One request per hop back through a relation chain. Deeper chains stay
// partial and are named from the part their titles share instead.
const MAX_EXPANSION_ROUNDS = 3;

// Relations barely change, so the graph is kept for the session and shared
// by every rankings request instead of being rebuilt on each filter change.
const franchiseGraph = createFranchiseGraph();
const franchiseAttempted = new Set<number>();

export function clearFranchiseCache(): void {
  franchiseGraph.clear();
  franchiseAttempted.clear();
}

// Load relations for the listed entries and everything they link back to, so
// chains can be followed to their root. Chains that stay unresolved fall
// back to title matching.
async function expandFranchiseGraph(seeds: number[]): Promise<void> {
  for (let round = 0; round < MAX_EXPANSION_ROUNDS; round++) {
    const pending = unexpandedIds(franchiseGraph, seeds).filter(
      (id) => !franchiseAttempted.has(id),
    );
    if (pending.length === 0) return;
    for (let offset = 0; offset < pending.length; offset += 50) {
      const ids = pending.slice(offset, offset + 50);
      let json;
      try {
        json = await anilistQuery(RELATION_LOOKUP_QUERY, { ids });
      } catch {
        // Rate limited or offline: keep what is already known.
        return;
      }
      ids.forEach((id) => franchiseAttempted.add(id));
      addMediaToGraph(franchiseGraph, json.data?.Page?.media ?? []);
    }
  }
}

export async function fetchRankings(opts: {
  type?: MediaType;
  perPage?: number;
  sort?: "SCORE_DESC" | "POPULARITY_DESC" | "TRENDING_DESC";
  year?: number | null;
  season?: string | null;
  format?: string | null;
} = {}): Promise<{ data: AnimeMedia[] }> {
  const type = opts.type === "MANGA" ? "MANGA" : "ANIME";
  const perPage = Math.min(opts.perPage || 50, 50);
  const sort = ["SCORE_DESC", "POPULARITY_DESC", "TRENDING_DESC"].includes(opts.sort || "")
    ? (opts.sort as string) : "SCORE_DESC";
  const { year = null, season = null, format = null } = opts;
  const hasFilters = year !== null || season !== null || format !== null;
  const isSeriesList = type === "ANIME" && format !== "MOVIE";

  const query = hasFilters
    ? `
      query ($type: MediaType, $page: Int, $perPage: Int, $sort: [MediaSort], $year: Int, $season: MediaSeason, $format: MediaFormat) {
        Page(page: $page, perPage: $perPage) {
          media(type: $type, sort: $sort, isAdult: false, seasonYear: $year, season: $season, format: $format) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `
    : `
      query ($type: MediaType, $page: Int, $perPage: Int, $sort: [MediaSort]) {
        Page(page: $page, perPage: $perPage) {
          media(type: $type, sort: $sort, isAdult: false, minimumTagRank: 60) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;

  const baseVariables: Record<string, unknown> = { type, perPage, sort: [sort] };
  if (year) baseVariables.year = year;
  if (season) baseVariables.season = season;
  if (format) baseVariables.format = format;

  const items: AnimeMedia[] = [];
  for (let page = 1; page <= MAX_RANKING_PAGES; page++) {
    const json = await anilistQuery(query, { ...baseVariables, page });
    const fetched: AnimeMedia[] = (json.data?.Page?.media ?? []).map(mapMedia);
    // Series rankings leave movies to the "Anime Movies" category.
    items.push(
      ...(isSeriesList
        ? fetched.filter((item) => !isMovieFormat(item.format))
        : fetched),
    );
    if (fetched.length < perPage) break;
    // Cheap title-only estimate: enough distinct names to fill the list?
    if (dedupeRankings(items).length >= RANKING_TARGET_ROWS) break;
  }

  if (type !== "ANIME") return { data: dedupeRankings(items).slice(0, perPage) };

  addPlaceholders(franchiseGraph, items);
  await expandFranchiseGraph(items.map((item) => item.id));
  return { data: collapseByFranchise(items, franchiseGraph).slice(0, perPage) };
}

// ── /anime/search ────────────────────────────────────────────────
const SORT_VALUES = new Set(SORTS.map((option) => option.value));
const EPISODE_BOUNDS: Record<string, { greater: number; lesser?: number }> = {
  short: { greater: 0, lesser: 13 },
  standard: { greater: 12, lesser: 25 },
  long: { greater: 24, lesser: 50 },
  verylong: { greater: 49 },
};

export async function searchAnime(opts: {
  q?: string;
  type?: MediaType;
  perPage?: number;
  page?: number;
  genre?: string | null;
  tag?: string | null;
  year?: number | null;
  season?: string | null;
  status?: string | null;
  format?: string | null;
  minScore?: number | null;
  episodes?: string | null;
  sort?: string | null;
  adultOnly?: boolean;
} = {}): Promise<{ data: AnimeMedia[]; hasNextPage: boolean }> {
  const search = (opts.q || "").trim();
  const type = opts.type === "MANGA" ? "MANGA" : "ANIME";
  const perPage = Math.min(opts.perPage || 20, 50);
  const page = Math.max(1, Math.floor(opts.page || 1));
  const genre = opts.genre || null;
  const tag = opts.tag || null;
  const season =
    type === "ANIME" && SEASONS.includes(opts.season as (typeof SEASONS)[number])
      ? (opts.season as string)
      : null;
  const minScore = Number.isFinite(opts.minScore) ? Number(opts.minScore) : null;
  const episodes =
    opts.episodes && EPISODE_BOUNDS[opts.episodes] ? EPISODE_BOUNDS[opts.episodes] : null;
  const sort =
    opts.sort && SORT_VALUES.has(opts.sort)
      ? opts.sort
      : search
        ? "SEARCH_MATCH"
        : "POPULARITY_DESC";

  const isHentaiFilter = type === "ANIME" && genre?.toLocaleLowerCase() === "hentai";
  const isAdultFilter = opts.adultOnly ?? (isHentaiFilter ? true : !search || !!genre ? false : undefined);
  const varDefs = ["$type: MediaType", "$page: Int", "$perPage: Int"];
  // General text searches can explicitly request either safety partition so
  // the UI can include and blur adult matches without hiding ordinary titles.
  const filters = ["type: $type", `sort: ${sort}`];
  if (isAdultFilter !== undefined) filters.push(`isAdult: ${isAdultFilter}`);
  const variables: Record<string, unknown> = { type, page, perPage };
  if (search) {
    varDefs.push("$search: String");
    filters.push("search: $search");
    variables.search = search;
  }
  addCategoryFilter(genre, varDefs, filters, variables);
  if (tag) { varDefs.push("$tag: String"); filters.push("tag: $tag"); variables.tag = tag; }
  if (season) {
    // seasonYear also covers the tail of the previous year (Winter 2017
    // includes December 2016), so it replaces the start-date bounds.
    varDefs.push("$season: MediaSeason", "$seasonYear: Int");
    filters.push("season: $season", "seasonYear: $seasonYear");
    variables.season = season;
    variables.seasonYear = opts.year || latestSeasonYear(season);
  } else if (opts.year) {
    varDefs.push("$fromDate: FuzzyDateInt", "$toDate: FuzzyDateInt");
    filters.push("startDate_greater: $fromDate", "startDate_lesser: $toDate");
    variables.fromDate = opts.year * 10000 - 1;
    variables.toDate = (opts.year + 1) * 10000;
  }
  if (opts.status) { varDefs.push("$status: MediaStatus"); filters.push("status: $status"); variables.status = opts.status; }
  if (opts.format) { varDefs.push("$format: MediaFormat"); filters.push("format: $format"); variables.format = opts.format; }
  if (minScore && minScore > 0) {
    varDefs.push("$minScore: Int");
    filters.push("averageScore_greater: $minScore");
    variables.minScore = minScore - 1;
  }
  if (episodes) {
    varDefs.push("$episodesMin: Int");
    filters.push("episodes_greater: $episodesMin");
    variables.episodesMin = episodes.greater;
    if (episodes.lesser !== undefined) {
      varDefs.push("$episodesMax: Int");
      filters.push("episodes_lesser: $episodesMax");
      variables.episodesMax = episodes.lesser;
    }
  }

  const query = `
    query (${varDefs.join(", ")}) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { hasNextPage }
        media(${filters.join(", ")}) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `;

  const json = await anilistQuery(query, variables);
  return {
    data: (json.data?.Page?.media ?? []).map(mapMedia),
    hasNextPage: !!json.data?.Page?.pageInfo?.hasNextPage,
  };
}

// ── /anime/recent ────────────────────────────────────────────────
// The latest episodes that have aired, newest first, one entry per anime.
export interface RecentEpisode {
  id: number;
  episode: number;
  airingAt: number;
  media: AnimeMedia;
}

export async function fetchRecentEpisodes(
  days = 7,
  perPage = 50,
  now = new Date(),
): Promise<RecentEpisode[]> {
  const end = Math.floor(now.getTime() / 1000);
  const start = end - days * 86400;
  const json = await anilistQuery(`
    query ($start: Int, $end: Int, $perPage: Int) {
      Page(perPage: $perPage) {
        airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME_DESC) {
          id airingAt episode
          media {
            ${MEDIA_FIELDS}
          }
        }
      }
    }
  `, { start, end, perPage: Math.min(perPage, 50) });

  const seen = new Set<number>();
  const recent: RecentEpisode[] = [];
  for (const schedule of json.data?.Page?.airingSchedules ?? []) {
    const media = schedule.media;
    if (!media || media.isAdult || seen.has(media.id)) continue;
    seen.add(media.id);
    recent.push({
      id: schedule.id,
      episode: schedule.episode,
      airingAt: schedule.airingAt,
      media: mapMedia(media),
    });
  }
  return recent;
}

// Lightweight metadata for recommendation rows that predate stored genres.
// Avoid fetching cast and franchise relations just to discover genre names.
export async function fetchAnimeGenres(id: number): Promise<string[]> {
  const json = await anilistQuery(`query ($id: Int) {
    Media(id: $id, type: ANIME) { genres }
  }`, { id });
  const genres = json.data?.Media?.genres;
  return Array.isArray(genres)
    ? genres.filter((genre: unknown): genre is string => typeof genre === "string")
    : [];
}

// Lightweight refresh for saved titles; avoid fetching cast/relations per card.
export async function fetchAnimeRelease(id: number) {
  const json = await anilistQuery(`query ($id: Int) {
    Media(id: $id) { status startDate { year month day } seasonYear }
  }`, { id });
  const media = json.data?.Media;
  if (!media) throw new Error("Release information unavailable");
  return { status: media.status || "", startDate: (media.startDate ?? null) as PartialReleaseDate | null, year: media.startDate?.year ?? media.seasonYear ?? null };
}

// ── /anime/details/:id ───────────────────────────────────────────
export async function fetchAnimeDetails(id: number) {
  const query = `
    query ($id: Int) {
      Media(id: $id) {
        id
        idMal
        isAdult
        title { romaji english native }
        coverImage { large extraLarge }
        bannerImage
        description(asHtml: false)
        genres
        tags { name rank }
        averageScore
        meanScore
        popularity
        favourites
        format
        status
        episodes
        duration
        chapters
        volumes
        seasonYear
        startDate { year month day }
        season
        source
        studios(isMain: true) { nodes { name } }
        characters(sort: ROLE, perPage: 12) {
          edges {
            role
            node { id name { full } image { large } }
            voiceActors(language: JAPANESE) { id name { full } image { large } }
          }
        }
        relations {
          edges {
            relationType
            node { id title { english romaji } coverImage { large } format seasonYear }
          }
        }
        trailer { id site }
        externalLinks { url site }
        nextAiringEpisode { episode timeUntilAiring }
      }
    }
  `;

  const json = await anilistQuery(query, { id });
  const m = json.data?.Media;
  if (!m) throw new Error("Not found");

  return {
    id: m.id,
    isAdult: m.isAdult === true,
    malId: m.idMal ?? null,
    title: {
      english: m.title?.english || null,
      romaji: m.title?.romaji || null,
      native: m.title?.native || null,
      display: m.title?.english || m.title?.romaji || m.title?.native || "Unknown",
    },
    cover: m.coverImage?.extraLarge || m.coverImage?.large || "",
    banner: m.bannerImage || "",
    description: (m.description || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<[^>]*>/g, "").trim(),
    genres: m.genres || [],
    tags: (m.tags || []).slice(0, 8).map((t: any) => ({ name: t.name, rank: t.rank })),
    score: m.averageScore ?? null,
    meanScore: m.meanScore ?? null,
    popularity: m.popularity ?? 0,
    favourites: m.favourites ?? 0,
    format: m.format || "",
    status: m.status || "",
    episodes: m.episodes ?? null,
    duration: m.duration ?? null,
    chapters: m.chapters ?? null,
    volumes: m.volumes ?? null,
    year: m.startDate?.year ?? m.seasonYear ?? null,
    startDate: (m.startDate ?? null) as PartialReleaseDate | null,
    season: m.season ?? null,
    source: m.source ?? null,
    studios: (m.studios?.nodes || []).map((s: any) => s.name),
    characters: (m.characters?.edges || []).map((e: any) => ({
      id: e.node?.id,
      name: e.node?.name?.full || "",
      image: e.node?.image?.large || "",
      role: e.role || "",
      voiceActor: e.voiceActors?.[0]
        ? { name: e.voiceActors[0].name?.full || "", image: e.voiceActors[0].image?.large || "" }
        : null,
    })),
    relations: (m.relations?.edges || [])
      .filter((e: any) => ["SEQUEL", "PREQUEL", "SIDE_STORY", "ADAPTATION"].includes(e.relationType))
      .map((e: any) => ({
        id: e.node?.id,
        title: e.node?.title?.english || e.node?.title?.romaji || "",
        cover: e.node?.coverImage?.large || "",
        format: e.node?.format || "",
        year: e.node?.seasonYear ?? null,
        relationType: e.relationType,
      })),
    trailer: m.trailer?.id ? { id: m.trailer.id, site: m.trailer.site } : null,
    nextAiring: m.nextAiringEpisode ?? null,
  };
}

// Fetch lightweight relations across the entire continuity, not just one hop.
export async function fetchAnimeSeasons(id: number) {
  const chain = await collectSeasonChain(id, async (ids) => {
    const results: SeasonMedia[] = [];
    for (let offset = 0; offset < ids.length; offset += 50) {
      const json = await anilistQuery(`
        query ($ids: [Int]) {
          Page(perPage: 50) {
            media(id_in: $ids, type: ANIME) {
              id title { english romaji } format seasonYear
              startDate { year month day }
              relations { edges { relationType node { id type } } }
            }
          }
        }
      `, { ids: ids.slice(offset, offset + 50) });
      results.push(...(json.data?.Page?.media ?? []).map((m: any): SeasonMedia => ({
        id: m.id,
        title: m.title?.english || m.title?.romaji || "Unknown",
        format: m.format || "",
        year: m.startDate?.year ?? m.seasonYear ?? null,
        startDate: [m.startDate?.year ?? m.seasonYear ?? 9999, m.startDate?.month ?? 1, m.startDate?.day ?? 1]
          .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, "0")).join("-"),
        relations: (m.relations?.edges ?? []).map((edge: any) => ({
          id: edge.node.id, type: edge.node.type, relationType: edge.relationType,
        })),
      })));
    }
    return results;
  });
  return labelSeasons(chain);
}

// ── /character/trending ──────────────────────────────────────────
export async function fetchTrendingCharacters(perPage = 20) {
  perPage = Math.min(perPage, 50);
  const query = `
    query ($perPage: Int) {
      Page(perPage: $perPage) {
        characters(sort: FAVOURITES_DESC) {
          id
          name { full }
          image { large }
          favourites
          media(sort: POPULARITY_DESC, perPage: 1) {
            edges { node { title { english romaji } } }
          }
        }
      }
    }
  `;
  const json = await anilistQuery(query, { perPage });
  const characters = json.data?.Page?.characters ?? [];
  return {
    data: characters.map((c: any) => ({
      id: c.id,
      name: c.name?.full || "",
      image: c.image?.large || "",
      popularity: c.favourites ?? 0,
      topAnime: c.media?.edges?.[0]?.node?.title?.english
        || c.media?.edges?.[0]?.node?.title?.romaji
        || null,
    })),
  };
}

// ── /character/:id ───────────────────────────────────────────────
export async function fetchCharacter(id: number) {
  const query = `
    query ($id: Int) {
      Character(id: $id) {
        id
        name { full native alternative }
        image { large }
        description(asHtml: false)
        gender
        age
        bloodType
        favourites
        dateOfBirth { year month day }
        media(sort: POPULARITY_DESC, perPage: 12) {
          edges {
            characterRole
            node { id title { english romaji } coverImage { large } format seasonYear }
          }
        }
      }
    }
  `;
  const json = await anilistQuery(query, { id });
  const c = json.data?.Character;
  if (!c) throw new Error("Not found");

  return {
    id: c.id,
    name: { full: c.name?.full || "", native: c.name?.native || "", alternatives: c.name?.alternative || [] },
    image: c.image?.large || "",
    description: (c.description || "").replace(/<[^>]*>/g, "").replace(/~!/g, "").replace(/!~/g, ""),
    gender: c.gender || null,
    age: c.age || null,
    bloodType: c.bloodType || null,
    popularity: c.favourites ?? 0,
    dateOfBirth: c.dateOfBirth || null,
    appearances: (c.media?.edges || []).map((e: any) => ({
      id: e.node?.id,
      title: e.node?.title?.english || e.node?.title?.romaji || "",
      cover: e.node?.coverImage?.large || "",
      format: e.node?.format || "",
      year: e.node?.seasonYear ?? null,
      role: e.characterRole || "",
    })),
  };
}
