import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useWatchlist } from "@/hooks/useWatchlist";
import { useAuth } from "@/lib/auth-context";
import { savedKey, type SavedTitle, type SavedStatus } from "@/lib/watchlist";
import { fetchAnimeRelease } from "@/lib/anilist";
import { fetchMovieDetails, fetchTvDetails } from "@/lib/tmdb";
import {
  animeReleaseState,
  movieReleaseState,
  tvReleaseState,
  formatReleaseDate,
} from "@/lib/release";
import AvailabilityBadge from "@/components/AvailabilityBadge";

function SavedCard({
  item,
  remote = false,
}: {
  item: SavedTitle;
  remote?: boolean;
}) {
  const { remove, setStatus } = useWatchlist();
  const [error, setError] = useState("");
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ["saved-release", item.kind, item.id],
    queryFn: async () => {
      if (item.kind === "movie" || item.kind === "tv") {
        const title =
          item.kind === "tv"
            ? await fetchTvDetails(String(item.id))
            : await fetchMovieDetails(String(item.id));
        return {
          state:
            item.kind === "tv"
              ? tvReleaseState(title)
              : movieReleaseState(title),
          date: formatReleaseDate(title.releaseDate),
        };
      }
      const anime = await fetchAnimeRelease(item.id);
      return {
        state: animeReleaseState(anime),
        date: formatReleaseDate(anime.startDate, anime.year),
      };
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  function change(action: () => void) {
    try {
      action();
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update list");
    }
  }
  return (
    <article
      className={`rounded-xl border bg-card p-3 ${data?.state === "released" && item.status === "PLANNING" ? "border-green-500/50" : "border-border"}`}
    >
      <Link
        href={
          item.kind === "movie"
            ? `/movies/${item.id}`
            : item.kind === "tv"
              ? `/tv/${item.id}`
              : `/wiki/${item.id}`
        }
        className="flex gap-3"
      >
        {item.cover && (
          <img
            src={item.cover}
            alt=""
            loading="lazy"
            className="w-16 h-24 rounded object-cover"
          />
        )}
        <div className="min-w-0">
          <h2 className="font-semibold text-sm text-foreground">
            {item.title}
          </h2>
          <p className="text-xs text-muted-foreground capitalize mt-1">
            {item.kind === "tv" ? "TV show" : item.kind} ·{" "}
            {remote ? "AniList plan" : "Saved on this browser"}
          </p>
          {data && (
            <div className="mt-2">
              <AvailabilityBadge state={data.state} />
              <p className="text-xs text-muted-foreground mt-1">{data.date}</p>
              {data.state === "released" && item.status === "PLANNING" && (
                <p className="text-xs text-green-400 mt-1">
                  Your planned title has been released.
                </p>
              )}
            </div>
          )}
        </div>
      </Link>
      {isPending && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          Checking release…
        </p>
      )}
      {isError && (
        <p className="text-xs text-muted-foreground mt-2">
          Release check unavailable.{" "}
          <button onClick={() => void refetch()} className="underline">
            Retry
          </button>
        </p>
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        {remote ? (
          <Link href="/profile" className="text-xs text-accent underline">
            Manage on profile
          </Link>
        ) : (
          <>
            <select
              aria-label={`Watchlist status for ${item.title}`}
              value={item.status}
              onChange={(e) =>
                change(() =>
                  setStatus(savedKey(item), e.target.value as SavedStatus),
                )
              }
              className="text-xs bg-muted p-2 rounded"
            >
              <option value="PLANNING">Plan to Watch</option>
              <option value="CURRENT">Watching</option>
              <option value="COMPLETED">Completed</option>
            </select>
            <button
              aria-label={`Remove ${item.title} from this browser’s watchlist`}
              onClick={() => change(() => remove(savedKey(item)))}
              className="text-xs text-muted-foreground underline"
            >
              Remove
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400 mt-2">
          {error}
        </p>
      )}
    </article>
  );
}

export default function WatchlistPage() {
  const { items } = useWatchlist();
  const queryClient = useQueryClient();
  const { watchlist } = useAuth();
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const remote = watchlist
    .filter(
      (item) =>
        item.type === "ANIME" &&
        item.status === "PLANNING" &&
        !items.some(
          (saved) => saved.kind === "anime" && saved.id === item.mediaId,
        ),
    )
    .map((item) => ({
      id: item.mediaId,
      title: item.title,
      cover: item.cover,
      kind: "anime" as const,
      status: "PLANNING" as const,
      savedAt: 0,
      remote: true,
    }));
  const combined = [
    ...items.map((item) => ({ ...item, remote: false })),
    ...remote,
  ].filter((item) => filter === "all" || item.kind === filter);
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(combined.length / 12) - 1),
  );
  return (
    <div className="min-h-screen pt-24 pb-20 px-4 max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold">Your Watchlist</h1>
      <p className="text-sm text-muted-foreground mt-2">
        Anime, movies and TV shows you plan to watch, together. Browser saves stay on this
        device; signed-in AniList anime plans also appear here. Release checks
        do not guarantee streams.
      </p>
      <button
        onClick={() =>
          void queryClient.invalidateQueries({ queryKey: ["saved-release"] })
        }
        className="mt-4 rounded border border-border px-3 py-2 text-xs"
      >
        Check releases again
      </button>
      <label className="block text-sm mt-5">
        Show
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(0);
          }}
          className="ml-2 bg-muted border border-border rounded p-2"
        >
          <option value="all">All titles</option>
          <option value="anime">Anime</option>
          <option value="movie">Movies</option>
          <option value="tv">TV shows</option>
        </select>
      </label>
      {combined.length ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
          {combined
            .slice(currentPage * 12, (currentPage + 1) * 12)
            .map((item) => (
              <SavedCard
                key={savedKey(item)}
                item={item}
                remote={item.remote}
              />
            ))}
        </div>
      ) : (
        <div className="rounded-xl border border-border p-8 mt-6 text-muted-foreground">
          No saved titles yet. Use “Plan to Watch” on upcoming releases or
          detail pages.{" "}
          <Link href="/home" className="text-accent underline">
            Explore titles
          </Link>
        </div>
      )}
      {combined.length > 12 && (
        <div className="flex items-center gap-4 mt-5">
          <button
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </button>
          <span className="text-xs">
            Page {currentPage + 1} of {Math.ceil(combined.length / 12)}
          </span>
          <button
            disabled={(currentPage + 1) * 12 >= combined.length}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
