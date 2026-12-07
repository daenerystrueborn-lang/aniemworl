import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ChevronRight, Loader2, Play, Star } from "lucide-react";
import { fetchRecentEpisodes } from "@/lib/anilist";
import { canPlayAnime } from "@/lib/release";

function timeAgo(airingAt: number, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - airingAt * 1000) / 60000));
  if (minutes < 60) return minutes <= 1 ? "Just now" : `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${days}d ago`;
}

/** Anime whose latest episode aired recently, newest first. */
export default function LatestReleases() {
  const { data: items = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["latest-releases"],
    queryFn: () => fetchRecentEpisodes(),
    staleTime: 5 * 60 * 1000,
  });

  return (
    <section>
      <div className="flex items-center justify-between mb-3 sm:mb-4">
        <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse shadow-sm shadow-green-500/50" />
          Latest Releases
        </h2>
        <Link
          href="/anime?status=RELEASING"
          className="text-xs text-muted-foreground hover:text-accent flex items-center gap-0.5 transition-colors group"
        >
          See all{" "}
          <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>
      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <p role="alert" className="text-sm text-muted-foreground">
          Could not load the latest releases.{" "}
          <button
            onClick={() => void refetch()}
            className="text-accent hover:underline"
          >
            Try again
          </button>
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No episodes have aired in the last week.
        </p>
      ) : (
        <div className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-2 -mx-1 px-1 scrollbar-none">
          {items.map(({ id, episode, airingAt, media }) => (
            <Link
              key={id}
              href={canPlayAnime(media) ? `/watch/${media.id}` : `/wiki/${media.id}`}
              className="shrink-0 w-32 sm:w-40 block group cursor-pointer"
            >
              <div className="relative rounded-xl overflow-hidden border border-border bg-card aspect-[2/3] mb-2 shadow-md group-hover:shadow-xl group-hover:shadow-accent/10 group-hover:border-accent/30 transition-all duration-300">
                {media.cover ? (
                  <img
                    src={media.cover}
                    alt={media.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="w-full h-full bg-muted" />
                )}
                {media.score && (
                  <div className="absolute top-1.5 left-1.5 flex items-center gap-0.5 bg-black/75 text-yellow-400 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                    <Star className="w-2.5 h-2.5 fill-yellow-400" />
                    {(media.score / 10).toFixed(1)}
                  </div>
                )}
                <span className="absolute bottom-1.5 left-1.5 bg-accent text-accent-foreground text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                  EP {episode}
                </span>
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-center pb-3">
                  <div className="bg-accent rounded-full p-2 shadow-lg shadow-accent/30 scale-90 group-hover:scale-100 transition-transform">
                    <Play className="w-4 h-4 text-accent-foreground fill-accent-foreground" />
                  </div>
                </div>
              </div>
              <p className="text-xs font-semibold text-foreground line-clamp-2 leading-snug">
                {media.title}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {timeAgo(airingAt)}
              </p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
