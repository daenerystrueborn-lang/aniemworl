import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Calendar, Loader2, Lock, Play, Star } from "lucide-react";
import { fetchTvDetails, fetchTvSeason } from "@/lib/tmdb";
import { tvEmbedUrl } from "@/lib/embed";
import {
  canPlayEpisode,
  formatReleaseDate,
  todayUtc,
  tvReleaseState,
} from "@/lib/release";
import AvailabilityBadge from "@/components/AvailabilityBadge";
import EmbedPlayer from "@/components/EmbedPlayer";
import SaveTitleButton from "@/components/SaveTitleButton";

export default function TvDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [season, setSeason] = useState<number | null>(null);
  const [episode, setEpisode] = useState<number | null>(null);
  const {
    data: show,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["tv-detail", id],
    queryFn: () => fetchTvDetails(id!),
    staleTime: 5 * 60 * 1000,
  });
  // Regular seasons only; season 0 holds specials.
  const seasons = useMemo(
    () => (show?.seasons ?? []).filter((entry) => entry.seasonNumber > 0),
    [show],
  );
  // Open on the latest season that has started.
  useEffect(() => {
    if (!seasons.length) return;
    const today = todayUtc();
    const started = seasons.filter(
      (entry) => !entry.airDate || entry.airDate <= today,
    );
    setSeason(
      (started.length ? started[started.length - 1] : seasons[0]).seasonNumber,
    );
    setEpisode(null);
  }, [seasons]);
  const {
    data: episodes = [],
    isLoading: episodesLoading,
    isError: episodesError,
    refetch: refetchEpisodes,
  } = useQuery({
    queryKey: ["tv-season", id, season],
    queryFn: () => fetchTvSeason(id!, season!),
    enabled: !!id && season !== null,
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading)
    return (
      <div role="status" className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
      </div>
    );
  if (isError || !show)
    return (
      <div
        role="alert"
        className="min-h-screen flex flex-col items-center justify-center gap-4 text-muted-foreground"
      >
        <p>Could not load this TV show.</p>
        <button onClick={() => void refetch()} className="text-accent">
          Try again
        </button>
        <Link href="/movies">Back to Movies &amp; TV</Link>
      </div>
    );

  const selectSeason = (seasonNumber: number) => {
    setSeason(seasonNumber);
    setEpisode(null);
  };

  return (
    <div className="min-h-screen bg-background pt-24 pb-20 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto">
        <Link
          href="/movies"
          className="text-sm text-muted-foreground hover:text-accent"
        >
          ← Movies &amp; TV
        </Link>
        <div className="flex flex-col sm:flex-row gap-6 mt-6">
          {show.poster && (
            <img
              src={show.poster}
              alt={show.title}
              className="w-40 sm:w-52 aspect-[2/3] object-cover rounded-xl border border-border self-start"
            />
          )}
          <div className="flex-1 min-w-0">
            <AvailabilityBadge state={tvReleaseState(show)} />
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground mt-2">
              {show.title}
            </h1>
            <p className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground mt-3">
              <span className="inline-flex items-center gap-2">
                <Calendar className="w-4 h-4" /> First aired:{" "}
                {formatReleaseDate(show.releaseDate)}
              </span>
              {show.rating && (
                <span className="inline-flex items-center gap-1 text-yellow-400 font-bold">
                  <Star className="w-3.5 h-3.5 fill-yellow-400" />
                  {show.rating.toFixed(1)}
                </span>
              )}
            </p>
            {show.genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {show.genres.map((genre) => (
                  <span
                    key={genre}
                    className="text-xs px-2 py-0.5 rounded border border-border bg-muted text-muted-foreground"
                  >
                    {genre}
                  </span>
                ))}
              </div>
            )}
            <p className="text-sm text-muted-foreground mt-5 leading-relaxed">
              {show.description || "Synopsis coming soon."}
            </p>
            <SaveTitleButton
              item={{
                id: show.id,
                kind: "tv",
                title: show.title,
                cover: show.poster,
              }}
            />
            <p className="text-xs text-muted-foreground mt-3">
              Episodes unlock once their air date has passed. Streaming
              availability depends on the source and is not guaranteed.
            </p>
          </div>
        </div>

        {episode !== null && season !== null && (
          <div className="mt-8">
            {show.imdbId ? (
              <div className="relative aspect-video bg-black rounded-xl overflow-hidden border border-border">
                <EmbedPlayer
                  key={`${season}:${episode}`}
                  src={tvEmbedUrl(show.imdbId, season, episode)}
                  title={`${show.title} S${season}E${episode}`}
                />
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
                No verified playback source is available for this show.
              </div>
            )}
          </div>
        )}

        <section className="mt-8">
          <h2 className="text-base font-bold text-foreground mb-3">Episodes</h2>
          {seasons.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No season information is available yet.
            </p>
          ) : (
            <>
              <div className="flex gap-1.5 overflow-x-auto pb-2 mb-3">
                {seasons.map((entry) => (
                  <button
                    key={entry.seasonNumber}
                    aria-pressed={season === entry.seasonNumber}
                    onClick={() => selectSeason(entry.seasonNumber)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      season === entry.seasonNumber
                        ? "bg-accent text-accent-foreground border-accent"
                        : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
                    }`}
                  >
                    {entry.name}
                    <span className="ml-1 opacity-70">
                      ({entry.episodeCount})
                    </span>
                  </button>
                ))}
              </div>
              {episodesLoading ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : episodesError ? (
                <p role="alert" className="text-sm text-muted-foreground">
                  Could not load this season.{" "}
                  <button
                    onClick={() => void refetchEpisodes()}
                    className="text-accent underline"
                  >
                    Try again
                  </button>
                </p>
              ) : episodes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No episodes are listed for this season yet.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-2">
                  {episodes.map((entry) => {
                    const playable = canPlayEpisode(entry);
                    return (
                      <button
                        key={entry.episodeNumber}
                        disabled={!playable}
                        aria-pressed={episode === entry.episodeNumber}
                        onClick={() => setEpisode(entry.episodeNumber)}
                        className={`flex items-center gap-3 text-left rounded-xl border p-3 transition-colors ${
                          episode === entry.episodeNumber
                            ? "border-accent bg-accent/10"
                            : "border-border bg-card hover:bg-muted/60"
                        } disabled:opacity-50 disabled:hover:bg-card`}
                      >
                        <span className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-xs font-bold text-foreground shrink-0">
                          {entry.episodeNumber}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground truncate">
                            {entry.name}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {playable
                              ? formatReleaseDate(entry.airDate)
                              : "Not aired yet"}
                          </span>
                        </span>
                        {playable ? (
                          <Play className="w-4 h-4 text-accent shrink-0" />
                        ) : (
                          <Lock className="w-4 h-4 text-muted-foreground shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
