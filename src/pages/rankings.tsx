import { useLocation, useSearch } from "wouter";
import { currentAnimeSeason, updateSearch } from "@/lib/browse-filters";
import { useQuery } from "@tanstack/react-query";
import { Star, Loader2 } from "lucide-react";
import { Link } from "wouter";
import { fetchRankings as fetchRankingsAniList } from "../lib/anilist";

const CATEGORIES = ["Anime", "Anime Movies"] as const;
type Category = typeof CATEGORIES[number];

const SORT_OPTIONS = [
  { label: "Score", value: "SCORE_DESC" },
  { label: "Popularity", value: "POPULARITY_DESC" },
  { label: "Trending", value: "TRENDING_DESC" },
] as const;
type SortValue = typeof SORT_OPTIONS[number]["value"];

const TIMEFRAME_LABELS = ["All Time", "This Year", "This Season"] as const;
type TimeframeLabel = typeof TIMEFRAME_LABELS[number];

const TYPE_MAP: Record<Category, string> = {
  Anime: "ANIME",
  "Anime Movies": "ANIME",
};

const FORMAT_MAP: Record<Category, string | null> = {
  Anime: null,
  "Anime Movies": "MOVIE",
};

interface AnimeItem {
  id: number;
  title: string;
  cover: string;
  banner: string;
  genres: string[];
  score: number | null;
  format: string;
  episodes: number | null;
  chapters: number | null;
  year: number | null;
  popularity: number;
}

interface FetchParams {
  type: string;
  sort: SortValue;
  year: number | null;
  season: string | null;
  format: string | null;
}

async function fetchRankings(p: FetchParams): Promise<AnimeItem[]> {
  const { data } = await fetchRankingsAniList({
    type: p.type === "MANGA" ? "MANGA" : "ANIME",
    perPage: 50,
    sort: p.sort,
    year: p.year,
    season: p.season,
    format: p.format,
  });
  return data;
}

export default function RankingsPage() {
  const { year, season } = currentAnimeSeason();
  const TIMEFRAMES = [
    { label: "All Time", year: null, season: null },
    { label: "This Year", year, season: null },
    { label: "This Season", year, season },
  ];
  const raw = useSearch();
  const [location, navigate] = useLocation();
  const params = new URLSearchParams(raw);
  const category: Category = params.get("category") === "movies" ? "Anime Movies" : "Anime";
  const sort: SortValue = SORT_OPTIONS.some(s => s.value === params.get("sort")) ? params.get("sort") as SortValue : "SCORE_DESC";
  const timeframeLabel: TimeframeLabel = TIMEFRAME_LABELS.some(t => t === params.get("time")) ? params.get("time") as TimeframeLabel : "All Time";
  const update = (patch: Record<string, string>) => navigate(`${location.split("?")[0]}${updateSearch(raw, patch)}`);

  const tf = TIMEFRAMES.find((t) => t.label === timeframeLabel)!;
  const apiType = TYPE_MAP[category];
  const format = FORMAT_MAP[category];

  const fetchParams: FetchParams = {
    type: apiType,
    sort,
    year: tf.year ?? null,
    season: tf.season ?? null,
    format,
  };

  const { data, isLoading, isError, refetch } = useQuery<AnimeItem[]>({
    queryKey: ["rankings", fetchParams],
    queryFn: () => fetchRankings(fetchParams),
    staleTime: 3 * 60 * 1000,
  });

  const items = data ?? [];

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-16 pb-20">
        <div className="mb-5 pt-4">
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-0.5">Rankings</h1>
          <p className="text-sm text-muted-foreground">Top-rated anime and anime movies. Live-action movies are in the Movies catalog.</p>
        </div>

        {/* Filter bar — scrollable on mobile */}
        <div className="flex gap-2 mb-5 overflow-x-auto pb-1 -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap">
          {/* Category */}
          <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg shrink-0">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                aria-pressed={category === cat}
                onClick={() => update({ category: cat === "Anime Movies" ? "movies" : "" })}
                className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
                  category === cat ? "bg-card text-foreground border border-border shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Sort */}
          <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg shrink-0">
            {SORT_OPTIONS.map((s) => (
              <button
                key={s.value}
                aria-pressed={sort === s.value}
                onClick={() => update({ sort: s.value })}
                className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
                  sort === s.value ? "bg-card text-foreground border border-border shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Timeframe */}
          <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg shrink-0">
            {TIMEFRAMES.map((t) => (
              <button
                key={t.label}
                aria-pressed={timeframeLabel === t.label}
                onClick={() => update({ time: t.label })}
                className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
                  timeframeLabel === t.label ? "bg-card text-foreground border border-border shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (<div role="alert" className="py-12 text-sm text-muted-foreground">Could not load rankings. <button onClick={() => void refetch()} className="text-accent underline">Try again</button></div>) : items.length === 0 ? (
          <div className="text-center text-muted-foreground py-20 text-sm">No results for this filter combination.</div>
        ) : (
          <div className="border border-border rounded-xl overflow-hidden">
            {/* Header */}
            <div className="grid grid-cols-[36px_1fr_72px] sm:grid-cols-[48px_1fr_100px] gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 bg-muted/30 border-b border-border text-xs font-medium text-muted-foreground">
              <span>#</span>
              <span>Title</span>
              <span className="text-center">Score</span>
            </div>

            {items.map((item, i) => (
              <Link
                key={item.id}
                href={`/wiki/${item.id}`}
                className="grid grid-cols-[36px_1fr_72px] sm:grid-cols-[48px_1fr_100px] gap-2 sm:gap-3 px-3 sm:px-4 py-3 items-center border-b border-border/50 last:border-b-0 hover:bg-muted/30 transition-colors"
              >
                <span className={`text-sm font-black ${i < 3 ? "text-accent" : "text-muted-foreground"}`}>
                  {i + 1}
                </span>

                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <div className="w-8 h-11 rounded overflow-hidden shrink-0 border border-border bg-muted">
                    {item.cover && (
                      <img src={item.cover} alt={item.title} className="w-full h-full object-cover" loading="lazy" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-medium text-foreground leading-snug line-clamp-2">{item.title}</p>
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {item.genres.slice(0, 2).map((g) => (
                        <span key={g} className="text-[9px] sm:text-[10px] text-muted-foreground bg-muted px-1 sm:px-1.5 py-0.5 rounded">
                          {g}
                        </span>
                      ))}
                      {item.year && (
                        <span className="text-[9px] sm:text-[10px] text-muted-foreground">{item.year}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-center">
                  {item.score ? (
                    <span className="inline-flex items-center gap-1 bg-accent/15 border border-accent/25 text-accent text-xs font-bold px-1.5 py-0.5 rounded">
                      <Star className="w-2.5 h-2.5 fill-accent" />{(item.score / 10).toFixed(1)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground/40 text-xs">N/A</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
