import { isValidReleaseDate, todayUtc } from "./release.ts";
// TMDB discovery and release verification. OMDb search results must be
// checked against full TMDB metadata before any movie player is mounted.

import type { OmdbMovie } from "./omdb.ts";

// TMDB v3 API key — safe to use client-side (unlike the v4 read token or
// account secrets), this is how TMDB's own docs expect it to be used.
const TMDB_KEY = "b61a2144fe43b143498fc39948320d99";
const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMG_BASE = "https://image.tmdb.org/t/p/w500";

interface TmdbMovie {
  id: number;
  title: string;
  release_date: string | null;
  poster_path: string | null;
  vote_average: number;
  overview: string;
  genre_ids: number[];
}

const GENRE_NAMES: Record<number, string> = {
  28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
  99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History",
  27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance",
  878: "Science Fiction", 10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western",
};

async function fetchExternalIds(tmdbId: number): Promise<string | null> {
  try {
    const res = await fetch(`${TMDB_BASE}/movie/${tmdbId}/external_ids?api_key=${TMDB_KEY}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.imdb_id || null;
  } catch {
    return null;
  }
}

async function toOmdbShape(m: TmdbMovie): Promise<OmdbMovie | null> {
  const imdbId = await fetchExternalIds(m.id);
  if (!imdbId) return null; // skip anything without a real IMDB id — the player needs it

  return {
    imdbID: imdbId,
    Title: m.title,
    Year: m.release_date ? m.release_date.slice(0, 4) : "",
    Type: "movie",
    Released: m.release_date || undefined,
    Poster: m.poster_path ? `${TMDB_IMG_BASE}${m.poster_path}` : "N/A",
    imdbRating: m.vote_average ? m.vote_average.toFixed(1) : undefined,
    Plot: m.overview || undefined,
    Genre: m.genre_ids.map((id) => GENRE_NAMES[id]).filter(Boolean).join(", ") || undefined,
  };
}

/**
 * Fetch TMDB's actual "Popular" movie list (real popularity ranking,
 * not a random keyword search) and map it to OmdbMovie shape.
 * `page` is TMDB's own paging (20 results per page).
 */
export async function fetchPopularMovies(page = 1): Promise<{ results: OmdbMovie[]; total: number }> {
  try {
    const res = await fetch(`${TMDB_BASE}/movie/popular?api_key=${TMDB_KEY}&page=${page}`);
    if (!res.ok) return { results: [], total: 0 };
    const data = await res.json();
    const raw: TmdbMovie[] = data.results ?? [];

    // Resolve IMDB ids in parallel; drop any that don't resolve
    const mapped = await Promise.all(raw.map(toOmdbShape));
    const results = mapped.filter((m): m is OmdbMovie => m !== null);

    return { results, total: data.total_results ?? results.length };
  } catch {
    return { results: [], total: 0 };
  }
}


export interface MovieDetails {
  id: number;
  title: string;
  poster: string;
  releaseDate: string | null;
  status: string;
  description: string;
  imdbId: string | null;
}

function mapMovie(m: any): MovieDetails {
  return {
    id: m.id, title: m.title || "Unknown movie",
    poster: m.poster_path ? `${TMDB_IMG_BASE}${m.poster_path}` : "",
    releaseDate: m.release_date || null,
    status: m.status || "", description: m.overview || "",
    imdbId: m.imdb_id || null,
  };
}

async function tmdbQuery(path: string, params: Record<string, string> = {}) {
  const search = new URLSearchParams({ api_key: TMDB_KEY, ...params });
  const res = await fetch(`${TMDB_BASE}${path}?${search}`);
  if (!res.ok) throw new Error("Could not load movie information");
  return res.json();
}

export async function fetchAnticipatedMovies(now = new Date()): Promise<MovieDetails[]> {
  const tomorrow = new Date(now);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const data = await tmdbQuery("/discover/movie", {
    sort_by: "popularity.desc", include_adult: "false", include_video: "false",
    "primary_release_date.gte": todayUtc(tomorrow),
  });
  return (data.results ?? [])
    .filter((m: TmdbMovie) => isValidReleaseDate(m.release_date) && m.release_date > todayUtc(now))
    .slice(0, 16).map(mapMovie);
}

export async function fetchMovieDetails(id: string): Promise<MovieDetails> {
  if (!/^[1-9]\d*$/.test(id)) throw new Error("Invalid movie ID");
  return mapMovie(await tmdbQuery(`/movie/${id}`));
}

// Search results don't contain release status: verify it before mounting a player.
export async function fetchMovieByImdb(imdbId: string): Promise<MovieDetails> {
  if (!/^tt\d+$/.test(imdbId)) throw new Error("Invalid IMDb ID");
  const data = await tmdbQuery(`/find/${imdbId}`, { external_source: "imdb_id" });
  const match = data.movie_results?.[0];
  if (!match?.id) throw new Error("Release information is unavailable for this movie");
  const movie = await fetchMovieDetails(String(match.id));
  if (movie.imdbId !== imdbId) throw new Error("Could not verify the movie identity");
  return movie;
}

// ── Movies & TV catalog ──────────────────────────────────────────
// One catalog for movies and TV series. TMDB uses different genre ids for
// the two, so each filter genre maps to one id per type (null = not offered).
export type CatalogMediaType = "movie" | "tv";

export const CATALOG_GENRES: { name: string; movie: number | null; tv: number | null }[] = [
  { name: "Action", movie: 28, tv: 10759 },
  { name: "Adventure", movie: 12, tv: 10759 },
  { name: "Animation", movie: 16, tv: 16 },
  { name: "Comedy", movie: 35, tv: 35 },
  { name: "Crime", movie: 80, tv: 80 },
  { name: "Documentary", movie: 99, tv: 99 },
  { name: "Drama", movie: 18, tv: 18 },
  { name: "Family", movie: 10751, tv: 10751 },
  { name: "Fantasy", movie: 14, tv: 10765 },
  { name: "History", movie: 36, tv: 36 },
  { name: "Horror", movie: 27, tv: 27 },
  { name: "Kids", movie: null, tv: 10762 },
  { name: "Music", movie: 10402, tv: 10402 },
  { name: "Mystery", movie: 9648, tv: 9648 },
  { name: "News", movie: null, tv: 10763 },
  { name: "Reality", movie: null, tv: 10764 },
  { name: "Romance", movie: 10749, tv: 10749 },
  { name: "Science Fiction", movie: 878, tv: 10765 },
  { name: "Soap", movie: null, tv: 10766 },
  { name: "Talk", movie: null, tv: 10767 },
  { name: "Thriller", movie: 53, tv: 53 },
  { name: "TV Movie", movie: 10770, tv: null },
  { name: "War", movie: 10752, tv: 10768 },
  { name: "Western", movie: 37, tv: 37 },
];

export const CATALOG_FORMATS = [
  { value: "movie", label: "Movies" },
  { value: "tv", label: "TV shows" },
];
export const CATALOG_STATUSES = [
  { value: "past", label: "Released" },
  { value: "upcoming", label: "Coming soon" },
];
export const CATALOG_RATINGS = [
  { value: "8", label: "8+ · Top rated" },
  { value: "7", label: "7+ · Great" },
  { value: "6", label: "6+ · Good" },
  { value: "5", label: "5+" },
];
export const CATALOG_SORTS = [
  { value: "popular", label: "Most popular" },
  { value: "rating", label: "Highest rated" },
  { value: "newest", label: "Newest" },
];

export interface CatalogFilters {
  q: string;
  genre: string;
  year: string;
  status: string;
  format: string;
  rating: string;
  sort: string;
  page: number;
}

export interface CatalogItem {
  id: number;
  mediaType: CatalogMediaType;
  title: string;
  poster: string;
  releaseDate: string | null;
  rating: number | null;
  overview: string;
  genreIds: number[];
  popularity: number;
}

const MAX_CATALOG_PAGE = 500;

function oneOf<T extends { value: string }>(value: string | null, options: readonly T[]): string {
  return options.some((option) => option.value === value) ? (value as string) : "";
}

// Genre links are shared by name; older links used TMDB's movie genre id.
function resolveGenre(value: string | null): string {
  const name = (value || "").trim();
  if (!name) return "";
  const byName = CATALOG_GENRES.find((genre) => genre.name.toLowerCase() === name.toLowerCase());
  if (byName) return byName.name;
  if (/^\d+$/.test(name)) {
    const byId = CATALOG_GENRES.find((genre) => String(genre.movie) === name || String(genre.tv) === name);
    if (byId) return byId.name;
  }
  return "";
}

export function parseCatalogFilters(search: string): CatalogFilters {
  const p = new URLSearchParams(search);
  const page = Number.parseInt(p.get("page") || "1", 10);
  return {
    q: (p.get("q") || "").slice(0, 200),
    genre: resolveGenre(p.get("genre")),
    year: /^\d{4}$/.test(p.get("year") || "") ? p.get("year")! : "",
    status: oneOf(p.get("status"), CATALOG_STATUSES),
    format: oneOf(p.get("format"), CATALOG_FORMATS),
    rating: oneOf(p.get("rating"), CATALOG_RATINGS),
    sort: oneOf(p.get("sort"), CATALOG_SORTS),
    page: Number.isFinite(page) ? Math.min(MAX_CATALOG_PAGE, Math.max(1, page)) : 1,
  };
}

function mapCatalogItem(raw: any, mediaType: CatalogMediaType): CatalogItem {
  return {
    id: raw.id,
    mediaType,
    title: raw.title || raw.name || "Untitled",
    poster: raw.poster_path ? `${TMDB_IMG_BASE}${raw.poster_path}` : "",
    releaseDate: raw.release_date || raw.first_air_date || null,
    rating: typeof raw.vote_average === "number" && raw.vote_average > 0 ? raw.vote_average : null,
    overview: raw.overview || "",
    genreIds: raw.genre_ids || [],
    popularity: raw.popularity || 0,
  };
}

function sortByOption(mediaType: CatalogMediaType, sort: string): string {
  if (sort === "rating") return "vote_average.desc";
  if (sort === "newest") return mediaType === "movie" ? "primary_release_date.desc" : "first_air_date.desc";
  return "popularity.desc";
}

async function discoverCatalog(
  mediaType: CatalogMediaType,
  genre: { movie: number | null; tv: number | null } | undefined,
  filters: CatalogFilters,
  page: number,
  now: Date,
): Promise<{ results: CatalogItem[]; pages: number }> {
  const dateKey = mediaType === "movie" ? "primary_release_date" : "first_air_date";
  const params: Record<string, string> = {
    include_adult: "false",
    page: String(page),
    sort_by: sortByOption(mediaType, filters.sort),
  };
  if (mediaType === "movie") params.include_video = "false";
  const genreId = genre?.[mediaType];
  if (genreId) params.with_genres = String(genreId);
  if (filters.year) params[mediaType === "movie" ? "primary_release_year" : "first_air_date_year"] = filters.year;
  if (filters.rating) params["vote_average.gte"] = filters.rating;
  // A rating sort would otherwise be led by titles with a single vote.
  if (filters.sort === "rating") params["vote_count.gte"] = "100";
  if (filters.status === "upcoming") {
    const tomorrow = new Date(now);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    params[`${dateKey}.gte`] = todayUtc(tomorrow);
  }
  if (filters.status === "past") params[`${dateKey}.lte`] = todayUtc(now);

  const data = await tmdbQuery(mediaType === "movie" ? "/discover/movie" : "/discover/tv", params);
  return {
    results: (data.results ?? []).map((item: any) => mapCatalogItem(item, mediaType)),
    pages: data.total_pages || 1,
  };
}

// Search results carry no server-side filters beyond the query, so the rest
// are applied to the results of the requested page.
function matchesCatalogFilters(item: CatalogItem, filters: CatalogFilters, now: Date): boolean {
  if (filters.format && item.mediaType !== filters.format) return false;
  if (filters.genre) {
    const id = CATALOG_GENRES.find((genre) => genre.name === filters.genre)?.[item.mediaType];
    if (!id || !item.genreIds.includes(id)) return false;
  }
  if (filters.year && item.releaseDate?.slice(0, 4) !== filters.year) return false;
  if (filters.rating && (item.rating ?? 0) < Number(filters.rating)) return false;
  if (filters.status) {
    if (!isValidReleaseDate(item.releaseDate)) return false;
    if (filters.status === "upcoming" && item.releaseDate <= todayUtc(now)) return false;
    if (filters.status === "past" && item.releaseDate > todayUtc(now)) return false;
  }
  return true;
}

export async function fetchCatalog(
  filters: CatalogFilters,
  now = new Date(),
): Promise<{ results: CatalogItem[]; page: number; pages: number }> {
  const page = Math.min(MAX_CATALOG_PAGE, Math.max(1, filters.page || 1));
  const search = filters.q.trim();

  if (search) {
    const data = await tmdbQuery("/search/multi", { query: search, page: String(page), include_adult: "false" });
    const results: CatalogItem[] = (data.results ?? [])
      .filter((item: any) => item.media_type === "movie" || item.media_type === "tv")
      .map((item: any) => mapCatalogItem(item, item.media_type))
      .filter((item: CatalogItem) => matchesCatalogFilters(item, filters, now));
    if (filters.sort === "rating") results.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    if (filters.sort === "newest") results.sort((a, b) => (b.releaseDate || "").localeCompare(a.releaseDate || ""));
    if (filters.sort === "popular") results.sort((a, b) => b.popularity - a.popularity);
    return { results, page, pages: Math.min(data.total_pages || 1, MAX_CATALOG_PAGE) };
  }

  const genre = CATALOG_GENRES.find((entry) => entry.name === filters.genre);
  const types = (["movie", "tv"] as const).filter(
    (type) => (!filters.format || filters.format === type) && (!genre || genre[type] !== null),
  );
  // One type failing (for example a rate limit) must not empty the catalog.
  const settled = await Promise.allSettled(
    types.map((type) => discoverCatalog(type, genre, filters, page, now)),
  );
  const results: CatalogItem[] = [];
  let pages = 1;
  let failure: unknown = null;
  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      results.push(...outcome.value.results);
      pages = Math.max(pages, outcome.value.pages);
    } else {
      failure = outcome.reason;
    }
  }
  if (!results.length && failure) throw failure;
  results.sort((a, b) => b.popularity - a.popularity);
  return { results, page, pages: Math.min(pages, MAX_CATALOG_PAGE) };
}

// ── TV series details ────────────────────────────────────────────
export interface TvSeason {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate: string | null;
  poster: string;
}

export interface TvDetails {
  id: number;
  title: string;
  poster: string;
  releaseDate: string | null;
  status: string;
  description: string;
  imdbId: string | null;
  rating: number | null;
  genres: string[];
  seasons: TvSeason[];
}

export async function fetchTvDetails(id: string): Promise<TvDetails> {
  if (!/^[1-9]\d*$/.test(id)) throw new Error("Invalid TV show ID");
  const m = await tmdbQuery(`/tv/${id}`, { append_to_response: "external_ids" });
  return {
    id: m.id,
    title: m.name || "Unknown show",
    poster: m.poster_path ? `${TMDB_IMG_BASE}${m.poster_path}` : "",
    releaseDate: m.first_air_date || null,
    status: m.status || "",
    description: m.overview || "",
    imdbId: m.external_ids?.imdb_id || null,
    rating: typeof m.vote_average === "number" && m.vote_average > 0 ? m.vote_average : null,
    genres: (m.genres ?? []).map((genre: any) => genre.name),
    seasons: (m.seasons ?? []).map((season: any) => ({
      seasonNumber: season.season_number,
      name: season.name || `Season ${season.season_number}`,
      episodeCount: season.episode_count ?? 0,
      airDate: season.air_date || null,
      poster: season.poster_path ? `${TMDB_IMG_BASE}${season.poster_path}` : "",
    })),
  };
}

export interface TvEpisode {
  episodeNumber: number;
  name: string;
  overview: string;
  airDate: string | null;
  runtime: number | null;
  still: string;
}

export async function fetchTvSeason(id: string, season: number): Promise<TvEpisode[]> {
  if (!/^[1-9]\d*$/.test(id)) throw new Error("Invalid TV show ID");
  const data = await tmdbQuery(`/tv/${id}/season/${season}`);
  return (data.episodes ?? []).map((episode: any) => ({
    episodeNumber: episode.episode_number,
    name: episode.name || `Episode ${episode.episode_number}`,
    overview: episode.overview || "",
    airDate: episode.air_date || null,
    runtime: episode.runtime ?? null,
    still: episode.still_path ? `${TMDB_IMG_BASE}${episode.still_path}` : "",
  }));
}
