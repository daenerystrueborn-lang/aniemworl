import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import BrowseFilters from "@/components/BrowseFilters";
import { browseMedia } from "@/lib/browse-media";
import { Search, Star, Loader2, TrendingUp, X } from "lucide-react";
import CharacterStrip from "../components/CharacterStrip";

interface AnimeItem {
  id: number;
  title: string;
  cover: string;
  genres: string[];
  score: number | null;
  format: string;
  episodes: number | null;
  chapters: number | null;
  year: number | null;
}

const TYPES = ["Anime", "Manga"] as const;

export default function WikiPage() {
  const { filters, input: search, setInput: handleInput, update } = useUrlFilters();
  const debouncedSearch = filters.q;
  const genre = filters.genre;
  const mediaType = filters.type === "MANGA" ? "Manga" : "Anime";
  const { data, isLoading, isError, refetch } = useQuery<AnimeItem[]>({
    queryKey: ["wiki-search", filters], queryFn: () => browseMedia(filters), staleTime: 2 * 60 * 1000,
  });
  const clearGenre = () => update({ genre: "" });

  const showing = debouncedSearch ? `Results for "${debouncedSearch}"` : genre ? `${genre} ${mediaType}` : `Trending ${mediaType}`;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-16 pb-20">
        <div className="mb-5 pt-4">
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-0.5">Wiki</h1>
          <p className="text-sm text-muted-foreground">Search any title to explore full details, characters, and more.</p>
        </div>

        <CharacterStrip />

        <div className="flex flex-wrap gap-2 sm:gap-3 mb-5">
          <div className="relative flex-1 min-w-[180px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <input
              aria-label="Search Wiki titles"
              type="search"
              placeholder="Search titles…"
              value={search}
              onChange={(e) => handleInput(e.target.value)}
              className="w-full bg-muted border border-border rounded pl-9 pr-3 py-2 sm:py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-accent/60"
            />
          </div>
          <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-lg">
            {TYPES.map((t) => (
              <button
                key={t}
                aria-pressed={mediaType === t}
                onClick={() => update({ type: t === "Manga" ? "MANGA" : "", format: "" })}
                className={`px-3 sm:px-4 py-1.5 rounded text-sm font-medium transition-all ${
                  mediaType === t ? "bg-card text-foreground border border-border shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <BrowseFilters filters={filters} update={update} manga={filters.type === "MANGA"} />

        {/* Active genre filter chip */}
        {genre && (
          <div className="mb-4 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 bg-accent/15 border border-accent/30 text-accent text-xs font-semibold px-3 py-1 rounded-full">
              {genre}
              <button aria-label="Remove genre filter" onClick={clearGenre} className="hover:text-accent/70 transition-colors ml-0.5">
                <X className="w-3 h-3" />
              </button>
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 mb-4">
          {!debouncedSearch && !genre && <TrendingUp className="w-4 h-4 text-accent" />}
          <h2 className="text-sm font-semibold text-foreground">{showing}</h2>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center h-48">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div role="alert" className="text-center text-muted-foreground py-16 text-sm">
            <p>Could not load titles. Please try again.</p>
            <button onClick={() => void refetch()} className="mt-3 text-accent hover:underline">Try again</button>
          </div>
        ) : !data?.length ? (
          <div className="text-center text-muted-foreground py-16 text-sm">No results found.</div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2 sm:gap-3">
            {data.map((item) => (
              <Link key={item.id} href={`/wiki/${item.id}`} className="group cursor-pointer">
                <div className="aspect-[2/3] rounded-lg overflow-hidden border border-border bg-muted mb-1.5 relative">
                  {item.cover ? (
                    <img
                      src={item.cover}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <span className="text-muted-foreground text-xs">No img</span>
                    </div>
                  )}
                  {item.score && (
                    <div className="absolute top-1.5 right-1.5 bg-accent text-accent-foreground text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5">
                      <Star className="w-2.5 h-2.5 fill-accent-foreground" />
                      {(item.score / 10).toFixed(1)}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors" />
                </div>
                <p className="text-xs text-foreground font-medium truncate leading-tight">{item.title}</p>
                <p className="text-[10px] text-muted-foreground truncate">{item.genres.slice(0, 2).join(" · ")}</p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
