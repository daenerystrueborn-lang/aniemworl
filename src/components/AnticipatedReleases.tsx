import SaveTitleButton from "@/components/SaveTitleButton";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Calendar, Lock, Loader2 } from "lucide-react";
import { fetchAnticipatedAnime } from "@/lib/anilist";
import { fetchAnticipatedMovies } from "@/lib/tmdb";
import { formatReleaseDate } from "@/lib/release";

interface ReleaseCard {
  id: number;
  title: string;
  poster: string;
  release: string;
  href: string;
}

export default function AnticipatedReleases({ type }: { type: "anime" | "movies" }) {
  const { data: items = [], isLoading, isError, refetch } = useQuery<ReleaseCard[]>({
    queryKey: ["anticipated", type],
    queryFn: async () => type === "anime"
      ? (await fetchAnticipatedAnime()).map(item => ({
          id: item.id, title: item.title, poster: item.cover,
          release: formatReleaseDate(item.startDate, item.year), href: `/wiki/${item.id}`,
        }))
      : (await fetchAnticipatedMovies()).map(item => ({
          id: item.id, title: item.title, poster: item.poster,
          release: formatReleaseDate(item.releaseDate), href: `/movies/${item.id}`,
        })),
    staleTime: 5 * 60 * 1000,
  });

  return (
    <section>
      <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
        <Calendar className="w-4 h-4 text-accent" /> Most Anticipated {type === "anime" ? "Anime" : "Movies"}
      </h2>
      <p className="text-xs text-muted-foreground mt-1 mb-4">Coming soon · Browse details now. Watching unlocks only after official release. Dates may change.</p>
      {isLoading ? (
        <div role="status" className="flex items-center justify-center h-40 gap-2 text-sm text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" /> Loading upcoming releases…</div>
      ) : isError ? (
        <div role="alert" className="py-8 text-sm text-muted-foreground">Could not load upcoming releases. <button onClick={() => void refetch()} className="text-accent hover:underline">Try again</button></div>
      ) : items.length === 0 ? (
        <p className="py-8 text-sm text-muted-foreground">No upcoming releases announced yet.</p>
      ) : (
        <div className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-2 -mx-1 px-1">
          {items.map(item => (
            <div key={item.id} className="shrink-0 w-32 sm:w-40"><Link href={item.href} className="group block">
              <div className="relative aspect-[2/3] rounded-xl overflow-hidden border border-border bg-muted mb-2 group-hover:border-accent/50 transition-colors">
                {item.poster && <img src={item.poster} alt={item.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />}
                <span className="absolute bottom-2 left-2 right-2 inline-flex items-center justify-center gap-1 rounded-md bg-black/80 text-white text-[10px] font-semibold py-1.5"><Lock className="w-3 h-3" /> Coming soon</span>
              </div>
              <p className="text-xs font-semibold text-foreground line-clamp-2 leading-snug">{item.title}</p>
              <p className="text-[11px] text-accent mt-1">{item.release}</p>
              <span className="text-[10px] text-muted-foreground">View details</span>
            </Link><SaveTitleButton item={{ id: item.id, kind: type === "anime" ? "anime" : "movie", title: item.title, cover: item.poster }} /></div>
          ))}
        </div>
      )}
    </section>
  );
}
