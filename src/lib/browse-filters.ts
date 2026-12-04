export const GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Fantasy",
  "Horror",
  "Mystery",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
  "Historical",
  "Psychological",
  "Mecha",
  "Music",
  "Isekai",
  "Military",
  "School",
];
export const FORMATS = [
  "TV",
  "TV_SHORT",
  "MOVIE",
  "OVA",
  "ONA",
  "SPECIAL",
  "MUSIC",
  "MANGA",
  "NOVEL",
  "ONE_SHOT",
];
export const STATUSES = [
  "RELEASING",
  "FINISHED",
  "NOT_YET_RELEASED",
  "HIATUS",
  "CANCELLED",
];
export interface BrowseFilters {
  q: string;
  genre: string;
  year: string;
  status: string;
  format: string;
  type: "ANIME" | "MANGA";
}
export function parseFilters(search: string): BrowseFilters {
  const p = new URLSearchParams(search);
  const year = p.get("year") || "";
  const type = p.get("type") === "MANGA" ? "MANGA" : "ANIME";
  const format = p.get("format") || "";
  const formatMatches =
    type === "MANGA"
      ? ["MANGA", "NOVEL", "ONE_SHOT"].includes(format)
      : !["MANGA", "NOVEL", "ONE_SHOT"].includes(format);
  return {
    q: (p.get("q") || "").slice(0, 200),
    genre: GENRES.includes(p.get("genre") || "") ? p.get("genre")! : "",
    year: /^\d{4}$/.test(year) && +year >= 1900 && +year <= 2200 ? year : "",
    status: STATUSES.includes(p.get("status") || "") ? p.get("status")! : "",
    format: FORMATS.includes(format) && formatMatches ? format : "",
    type,
  };
}
export function updateSearch(search: string, patch: Record<string, string>) {
  const p = new URLSearchParams(search);
  for (const [key, value] of Object.entries(patch)) {
    if (value) p.set(key, value);
    else p.delete(key);
  }
  const result = p.toString();
  return result ? `?${result}` : "";
}
export function currentAnimeSeason(now = new Date()) {
  return {
    year: now.getUTCFullYear(),
    season: ["WINTER", "SPRING", "SUMMER", "FALL"][
      Math.floor(now.getUTCMonth() / 3)
    ],
  };
}
