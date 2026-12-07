// AniList genres plus the popular tags that are browsed like genres.
export const GENRES = [
  "Action",
  "Adventure",
  "Boys Love",
  "Comedy",
  "Detective",
  "Drama",
  "Ecchi",
  "Fantasy",
  "Girls Love",
  "Gourmet",
  "Historical",
  "Horror",
  "Isekai",
  "Magic",
  "Mahou Shoujo",
  "Martial Arts",
  "Mecha",
  "Military",
  "Music",
  "Mystery",
  "Psychological",
  "Reincarnation",
  "Romance",
  "School",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Super Power",
  "Supernatural",
  "Survival",
  "Team Sports",
  "Thriller",
  "Urban Fantasy",
  "Vampire",
  "Video Games",
  "Villainess",
  "Workplace",
  "Zombie",
];

// AniList tags, not top-level genres: these are filtered with `tag`.
export const TAG_GENRES = new Set([
  "Boys Love",
  "Detective",
  "Girls Love",
  "Gourmet",
  "Historical",
  "Isekai",
  "Magic",
  "Martial Arts",
  "Military",
  "Reincarnation",
  "School",
  "Super Power",
  "Survival",
  "Team Sports",
  "Urban Fantasy",
  "Vampire",
  "Video Games",
  "Villainess",
  "Workplace",
  "Zombie",
]);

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
export const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"] as const;

export const RATINGS = [
  { value: "90", label: "9+ · Top rated" },
  { value: "80", label: "8+ · Great" },
  { value: "70", label: "7+ · Good" },
  { value: "60", label: "6+ · Decent" },
  { value: "50", label: "5+" },
];

export const EPISODE_RANGES = [
  { value: "short", label: "1–12 episodes" },
  { value: "standard", label: "13–24 episodes" },
  { value: "long", label: "25–49 episodes" },
  { value: "verylong", label: "50+ episodes" },
];

export const SORTS = [
  { value: "POPULARITY_DESC", label: "Most popular" },
  { value: "SCORE_DESC", label: "Highest rated" },
  { value: "START_DATE_DESC", label: "Newest" },
  { value: "TITLE_ENGLISH", label: "Title A–Z" },
  { value: "TRENDING_DESC", label: "Trending" },
];

// AniList refuses pages beyond page * perPage > 5000.
export const MAX_PAGE = 200;

export interface BrowseFilters {
  q: string;
  genre: string;
  tag: string;
  year: string;
  season: string;
  status: string;
  format: string;
  rating: string;
  episodes: string;
  sort: string;
  page: number;
  type: "ANIME" | "MANGA";
}

// Genre and tag names arrive from AniList itself (detail page chips), so any
// plausible name is accepted rather than only the ones listed above.
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} &.'\-]{0,39}$/u;
function cleanName(value: string | null): string {
  const name = (value || "").trim();
  return NAME_PATTERN.test(name) ? name : "";
}

function oneOf<T extends { value: string }>(
  value: string | null,
  options: readonly T[],
): string {
  return options.some((option) => option.value === value) ? (value as string) : "";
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
  const page = Number.parseInt(p.get("page") || "1", 10);
  return {
    q: (p.get("q") || "").slice(0, 200),
    genre: cleanName(p.get("genre")),
    tag: cleanName(p.get("tag")),
    year: /^\d{4}$/.test(year) && +year >= 1900 && +year <= 2200 ? year : "",
    season: SEASONS.includes(p.get("season") as (typeof SEASONS)[number])
      ? (p.get("season") as string)
      : "",
    status: STATUSES.includes(p.get("status") || "") ? p.get("status")! : "",
    format: FORMATS.includes(format) && formatMatches ? format : "",
    rating: oneOf(p.get("rating"), RATINGS),
    episodes: oneOf(p.get("episodes"), EPISODE_RANGES),
    sort: oneOf(p.get("sort"), SORTS),
    page: Number.isFinite(page) ? Math.min(MAX_PAGE, Math.max(1, page)) : 1,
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

/** The most recent year in which the given season has already started. */
export function latestSeasonYear(season: string, now = new Date()) {
  const current = currentAnimeSeason(now);
  return SEASONS.indexOf(season as (typeof SEASONS)[number]) >
    SEASONS.indexOf(current.season as (typeof SEASONS)[number])
    ? current.year - 1
    : current.year;
}
