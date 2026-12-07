export interface PartialReleaseDate {
  year: number | null;
  month: number | null;
  day: number | null;
}

export function todayUtc(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function isValidReleaseDate(value?: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function formatReleaseDate(date?: PartialReleaseDate | string | null, year?: number | null): string {
  if (typeof date === "string") {
    if (!isValidReleaseDate(date)) return year ? String(year) : "Release date TBA";
    return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }
  if (!date?.year) return year ? String(year) : "Release date TBA";
  if (!date.month) return String(date.year);
  return new Date(Date.UTC(date.year, date.month - 1, date.day || 1)).toLocaleDateString("en-GB", {
    ...(date.day ? { day: "numeric" as const } : {}), month: "short", year: "numeric", timeZone: "UTC",
  });
}

export function canPlayAnime(media: { status?: string | null; startDate?: PartialReleaseDate | null }, now = new Date()) {
  if (!["RELEASING", "FINISHED", "HIATUS"].includes(media.status || "")) return false;
  const date = media.startDate;
  if (date?.year) {
    const earliest = `${String(date.year).padStart(4, "0")}-${String(date.month || 1).padStart(2, "0")}-${String(date.day || 1).padStart(2, "0")}`;
    if (earliest > todayUtc(now)) return false;
  }
  return true;
}

export function canPlayMovie(movie: { status?: string; releaseDate?: string | null; imdbId?: string | null }, now = new Date()) {
  return movie.status === "Released" && !!movie.imdbId && isValidReleaseDate(movie.releaseDate) && movie.releaseDate <= todayUtc(now);
}

export type ReleaseState = "upcoming" | "released" | "unknown" | "cancelled";
export function movieReleaseState(movie: { status?: string; releaseDate?: string | null }, now = new Date()): ReleaseState {
  if (movie.status === "Canceled" || movie.status === "Cancelled") return "cancelled";
  if (isValidReleaseDate(movie.releaseDate) && movie.releaseDate > todayUtc(now)) return "upcoming";
  if (movie.status === "Released" && isValidReleaseDate(movie.releaseDate)) return "released";
  if (["Rumored", "Planned", "In Production", "Post Production"].includes(movie.status || "")) return "upcoming";
  return "unknown";
}
export function animeReleaseState(media: { status?: string | null; startDate?: PartialReleaseDate | null }, now = new Date()): ReleaseState {
  if (media.status === "CANCELLED") return "cancelled";
  if (canPlayAnime(media, now)) return "released";
  if (media.status === "NOT_YET_RELEASED" || media.startDate?.year) return "upcoming";
  return "unknown";
}

// TMDB series statuses: Returning Series, Ended, Canceled, Planned,
// In Production, Pilot.
export function tvReleaseState(show: { status?: string; releaseDate?: string | null }, now = new Date()): ReleaseState {
  if (show.status === "Canceled" || show.status === "Cancelled") return "cancelled";
  if (["Planned", "In Production", "Pilot"].includes(show.status || "")) return "upcoming";
  if (isValidReleaseDate(show.releaseDate) && show.releaseDate > todayUtc(now)) return "upcoming";
  if (isValidReleaseDate(show.releaseDate) && ["Returning Series", "Ended"].includes(show.status || "")) return "released";
  return "unknown";
}

// An episode is watchable only once its own air date has passed.
export function canPlayEpisode(episode: { airDate?: string | null }, now = new Date()) {
  return isValidReleaseDate(episode.airDate) && episode.airDate <= todayUtc(now);
}
