import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ChevronDown, ChevronRight, Loader2, Sparkles, Star } from "lucide-react";
import { fetchAnimeDetails, searchAnime, type AnimeMedia } from "@/lib/anilist";
import { canPlayAnime } from "@/lib/release";

const HISTORY_KEY = "watch-history";
const HISTORY_EVENT = "animeastral-watch-history-change";
const INITIAL_ROW_SIZE = 8;

type HistoryEntry = {
  animeTitle?: string;
  animeImage?: string;
  cover?: string;
  timestamp?: number;
  genres?: string[];
};
type WatchHistory = Record<string, HistoryEntry>;

function readHistory(): WatchHistory {
  try {
    const value = JSON.parse(localStorage.getItem(HISTORY_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

async function getRecommendations(id: string, historyGenres?: string[]): Promise<{ genres: string[]; items: AnimeMedia[] }> {
  let genres = (historyGenres || []).filter((genre) => typeof genre === "string");
  if (!genres.length) {
    const details = await fetchAnimeDetails(Number(id));
    genres = (details.genres || []).filter((genre: unknown): genre is string => typeof genre === "string");
  }
  genres = [...new Set(genres)].slice(0, 2);
  if (!genres.length) return { genres: [], items: [] };

  const results = await Promise.all(genres.map((genre) =>
    searchAnime({ type: "ANIME", genre, sort: "TRENDING_DESC", page: 1, perPage: 16 }),
  ));
  const watchedIds = new Set(Object.keys(readHistory()).map(Number));
  const byId = new Map<number, { item: AnimeMedia; matches: number }>;
  results.forEach((result) => result.data.forEach((item) => {
    if (item.id === Number(id) || watchedIds.has(item.id)) return;
    const previous = byId.get(item.id);
    byId.set(item.id, { item, matches: (previous?.matches || 0) + 1 });
  }));
  const items = [...byId.values()]
    .sort((a, b) => b.matches - a.matches || (b.item.score || 0) - (a.item.score || 0))
    .map(({ item }) => item);
  return { genres, items };
}

function RecommendationCard({ item }: { item: AnimeMedia }) {
  const href = canPlayAnime(item) ? `/watch/${item.id}` : `/wiki/${item.id}`;
  return (
    <article className="shrink-0 w-32 sm:w-40">
      <Link href={href} className="group block">
        <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-border bg-card shadow-md transition-all group-hover:border-accent/40 group-hover:shadow-xl group-hover:shadow-accent/10">
          {item.cover ? (
            <img src={item.cover} alt={item.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
          ) : <div className="h-full w-full bg-muted" />}
          {item.score && <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-yellow-300"><Star className="h-2.5 w-2.5 fill-current" />{(item.score / 10).toFixed(1)}</span>}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2 pt-8">
            <span className="text-[10px] font-medium text-white">{item.genres.slice(0, 2).join(" · ")}</span>
          </div>
        </div>
        <p className="mt-1.5 line-clamp-2 text-xs font-semibold leading-snug text-foreground">{item.title}</p>
        <p className="mt-0.5 text-[10px] text-muted-foreground">{item.year || ""}{item.year && item.format ? " · " : ""}{item.format}</p>
      </Link>
    </article>
  );
}

function RecommendationRow({ id, entry }: { id: string; entry: HistoryEntry }) {
  const [expanded, setExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["because-you-watched", id, entry.genres],
    queryFn: () => getRecommendations(id, entry.genres),
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
  const items = data?.items ?? [];
  const visibleItems = showAll ? items : items.slice(0, INITIAL_ROW_SIZE);
  const title = entry.animeTitle || `Anime #${id}`;
  const genreHref = data?.genres[0] ? `/anime?genre=${encodeURIComponent(data.genres[0])}` : "/anime";

  return (
    <section className="rounded-2xl border border-border bg-card/50 p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)} className="flex min-w-0 items-center gap-2 text-left">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
            {(entry.animeImage || entry.cover) ? <img src={entry.animeImage || entry.cover} alt="" className="h-full w-full object-cover" /> : <Sparkles className="h-4 w-4 text-accent" />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold text-foreground">Because you watched {title}</span>
            <span className="block text-[11px] text-muted-foreground">{data?.genres.join(" · ") || "Finding similar genres…"}</span>
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
        <Link href={genreHref} className="shrink-0 text-xs text-muted-foreground transition-colors hover:text-accent">Browse genre <ChevronRight className="inline h-3 w-3" /></Link>
      </div>

      {expanded && (isLoading ? (
        <div role="status" className="flex h-28 items-center justify-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Finding anime you might like…</div>
      ) : isError ? (
        <p role="alert" className="py-6 text-center text-xs text-muted-foreground">Couldn’t load recommendations right now.</p>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">No similar titles found yet.</p>
      ) : (
        <>
          <div className={showAll ? "grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8" : "flex gap-2.5 overflow-x-auto pb-2 scrollbar-none sm:gap-3"}>
            {visibleItems.map((item) => <RecommendationCard key={item.id} item={item} />)}
          </div>
          {items.length > INITIAL_ROW_SIZE && <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-3 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground">{showAll ? "Show less" : `Show all ${items.length}`}</button>}
        </>
      ))}
    </section>
  );
}

export default function BecauseYouWatched() {
  const [history, setHistory] = useState<WatchHistory>({});
  useEffect(() => {
    const update = () => setHistory(readHistory());
    update();
    window.addEventListener("storage", update);
    window.addEventListener(HISTORY_EVENT, update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener(HISTORY_EVENT, update);
    };
  }, []);

  const recent = useMemo(() => Object.entries(history)
    .filter(([id, entry]) => /^\d+$/.test(id) && entry && typeof entry === "object")
    .sort(([, a], [, b]) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 4), [history]);
  if (!recent.length) return null;

  return (
    <div className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-foreground sm:text-lg"><Sparkles className="h-4 w-4 text-accent" />Because you watch</h2>
        <p className="mt-1 text-xs text-muted-foreground">Recommendations match the genres of anime you’ve watched. Select a title to reveal its list.</p>
      </div>
      <div className="space-y-3">
        {recent.map(([id, entry]) => <RecommendationRow key={id} id={id} entry={entry} />)}
      </div>
    </div>
  );
}
