// Anime classifications from the supplied guide, mapped to AniList genre or
// tag names while keeping them grouped by the kind of classification they are.
export const GENRE_OPTIONS = [
  { value: "Action", label: "Action", group: "Core story genres" },
  { value: "Adventure", label: "Adventure", group: "Core story genres" },
  { value: "Comedy", label: "Comedy & gag", group: "Core story genres" },
  { value: "Drama", label: "Drama", group: "Core story genres" },
  { value: "Fantasy", label: "Fantasy", group: "Core story genres" },
  { value: "Sci-Fi", label: "Sci-Fi & speculative", group: "Core story genres" },
  { value: "Horror", label: "Horror", group: "Core story genres" },
  { value: "Mystery", label: "Mystery & detective", group: "Core story genres" },
  { value: "Thriller", label: "Thriller & suspense", group: "Core story genres" },
  { value: "Romance", label: "Romance", group: "Core story genres" },
  { value: "Slice of Life", label: "Slice of life", group: "Core story genres" },
  { value: "Sports", label: "Sports & competitive games", group: "Core story genres" },
  { value: "Historical", label: "Historical & period", group: "Core story genres" },
  { value: "Military", label: "Military & war", group: "Core story genres" },
  { value: "Music", label: "Music & idol", group: "Core story genres" },
  { value: "Gourmet", label: "Gourmet / culinary", group: "Core story genres" },
  { value: "Psychological", label: "Psychological & avant-garde", group: "Core story genres" },

  { value: "Isekai", label: "Isekai", group: "Anime subgenres & tropes" },
  { value: "Reverse Isekai", label: "Reverse isekai", group: "Anime subgenres & tropes" },
  { value: "Mecha", label: "Mecha", group: "Anime subgenres & tropes" },
  { value: "Mahou Shoujo", label: "Magical girl (Mahō Shōjo)", group: "Anime subgenres & tropes" },
  { value: "Iyashikei", label: "Iyashikei (healing)", group: "Anime subgenres & tropes" },
  { value: "Cute Girls Doing Cute Things", label: "CGDCT", group: "Anime subgenres & tropes" },
  { value: "Supernatural", label: "Supernatural & occult", group: "Anime subgenres & tropes" },
  { value: "Delinquents", label: "Delinquent / Yankī", group: "Anime subgenres & tropes" },
  { value: "Sekaikei", label: "Sekaikei", group: "Anime subgenres & tropes" },
  { value: "Kaiju", label: "Tokusatsu-inspired / Kaiju", group: "Anime subgenres & tropes" },

  { value: "Kodomomuke", label: "Kodomomuke", group: "Target demographics" },
  { value: "Shounen", label: "Shōnen", group: "Target demographics" },
  { value: "Shoujo", label: "Shōjo", group: "Target demographics" },
  { value: "Seinen", label: "Seinen", group: "Target demographics" },
  { value: "Josei", label: "Josei", group: "Target demographics" },

  { value: "Harem", label: "Harem", group: "Relationships & maturity" },
  { value: "Reverse Harem", label: "Reverse harem", group: "Relationships & maturity" },
  { value: "Boys Love", label: "Boys’ Love (BL / Yaoi)", group: "Relationships & maturity" },
  { value: "Girls Love", label: "Girls’ Love (GL / Yuri)", group: "Relationships & maturity" },
  { value: "Ecchi", label: "Ecchi", group: "Relationships & maturity" },
  { value: "Hentai", label: "Hentai / Adult (18+)", group: "Relationships & maturity" },

  { value: "Detective", label: "Detective", group: "Additional AniList tags" },
  { value: "Magic", label: "Magic", group: "Additional AniList tags" },
  { value: "Martial Arts", label: "Martial arts", group: "Additional AniList tags" },
  { value: "Reincarnation", label: "Reincarnation", group: "Additional AniList tags" },
  { value: "School", label: "School", group: "Additional AniList tags" },
  { value: "Super Power", label: "Super power", group: "Additional AniList tags" },
  { value: "Survival", label: "Survival", group: "Additional AniList tags" },
  { value: "Team Sports", label: "Team sports", group: "Additional AniList tags" },
  { value: "Urban Fantasy", label: "Urban fantasy", group: "Additional AniList tags" },
  { value: "Vampire", label: "Vampire", group: "Additional AniList tags" },
  { value: "Video Games", label: "Video games", group: "Additional AniList tags" },
  { value: "Villainess", label: "Villainess", group: "Additional AniList tags" },
  { value: "Workplace", label: "Workplace", group: "Additional AniList tags" },
  { value: "Zombie", label: "Zombie", group: "Additional AniList tags" },
] as const;

export const GENRES = GENRE_OPTIONS.map((option) => option.value);

// AniList tags, not top-level genres: these are filtered with `tag`.
export const TAG_GENRES = new Set([
  "Boys Love",
  "Cute Girls Doing Cute Things",
  "Delinquents",
  "Detective",
  "Girls Love",
  "Gourmet",
  "Historical",
  "Hentai",
  "Isekai",
  "Iyashikei",
  "Kaiju",
  "Kodomomuke",
  "Magic",
  "Mahou Shoujo",
  "Martial Arts",
  "Military",
  "Reverse Harem",
  "Reverse Isekai",
  "Reincarnation",
  "School",
  "Seinen",
  "Sekaikei",
  "Shoujo",
  "Shounen",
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
