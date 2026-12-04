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

export const MOVIE_GENRES = Object.entries(GENRE_NAMES).map(([id, name]) => ({ id, name }));
export interface MovieCatalogFilters { q?: string; year?: string; genre?: string; status?: string; page?: number }
export async function fetchMovieCatalog(filters: MovieCatalogFilters = {}, now = new Date()) {
  const params: Record<string, string> = { include_adult: "false", page: String(filters.page || 1) };
  const search = filters.q?.trim();
  if (search) {
    params.query = search;
    if (filters.year) params.primary_release_year = filters.year;
  } else {
    params.sort_by = "popularity.desc";
    params.include_video = "false";
    if (filters.year) params.primary_release_year = filters.year;
    if (filters.genre) params.with_genres = filters.genre;
    if (filters.status === "upcoming") { const tomorrow = new Date(now); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1); params["primary_release_date.gte"] = todayUtc(tomorrow); }
    if (filters.status === "past") params["primary_release_date.lte"] = todayUtc(now);
  }
  const data = await tmdbQuery(search ? "/search/movie" : "/discover/movie", params);
  const results = (data.results ?? []).filter((movie: TmdbMovie) => {
    if (filters.genre && !movie.genre_ids?.includes(Number(filters.genre))) return false;
    if (filters.status && !isValidReleaseDate(movie.release_date)) return false;
    if (filters.status === "upcoming" && movie.release_date! <= todayUtc(now)) return false;
    if (filters.status === "past" && movie.release_date! > todayUtc(now)) return false;
    return true;
  }).map(mapMovie);
  return { results: results as MovieDetails[], pages: Math.min(data.total_pages || 1, 500) };
}
