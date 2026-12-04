import SaveTitleButton from "@/components/SaveTitleButton";
import AvailabilityBadge from "@/components/AvailabilityBadge";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Calendar, Lock, Loader2, Play } from "lucide-react";
import { fetchMovieDetails } from "@/lib/tmdb";
import { canPlayMovie, movieReleaseState, formatReleaseDate } from "@/lib/release";
import MoviePlayback from "@/components/MoviePlayback";

export default function MovieDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [playingId, setPlayingId] = useState<string | null>(null);
  const { data: movie, isLoading, isError, refetch } = useQuery({
    queryKey: ["movie-detail", id], queryFn: () => fetchMovieDetails(id), staleTime: 60 * 1000,
  });
  if (isLoading) return <div role="status" className="min-h-screen flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-muted-foreground" /></div>;
  if (isError || !movie) return <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 text-muted-foreground"><p>Could not load this movie.</p><button onClick={() => void refetch()} className="text-accent">Try again</button><Link href="/home">Back home</Link></div>;
  const released = canPlayMovie(movie);
  const state = movieReleaseState(movie);
  return (
    <div className="min-h-screen bg-background pt-24 pb-20 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto">
        <Link href="/home" className="text-sm text-muted-foreground hover:text-accent">← Back home</Link>
        <div className="flex flex-col sm:flex-row gap-6 mt-6">
          {movie.poster && <img src={movie.poster} alt={movie.title} className="w-40 sm:w-52 aspect-[2/3] object-cover rounded-xl border border-border self-start" />}
          <div className="flex-1 min-w-0">
            <AvailabilityBadge state={state} unavailable={state === "released" && !released} />
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground mt-2">{movie.title}</h1>
            <p className="flex items-center gap-2 text-sm text-muted-foreground mt-3"><Calendar className="w-4 h-4" /> Release: {formatReleaseDate(movie.releaseDate)}</p>
            <p className="text-sm text-muted-foreground mt-5 leading-relaxed">{movie.description || "Synopsis coming soon."}</p>
            <SaveTitleButton item={{ id: movie.id, kind: "movie", title: movie.title, cover: movie.poster }} />
            {released && <p className="text-xs text-muted-foreground mt-3">Officially released. Streaming availability depends on the source and is not guaranteed.</p>}
            {released ? (
              <button onClick={() => setPlayingId(movie.imdbId)} className="inline-flex items-center gap-2 bg-accent text-accent-foreground rounded-lg px-5 py-2.5 text-sm font-semibold mt-6"><Play className="w-4 h-4" /> Watch movie</button>
            ) : (
              <div className="mt-6 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
                <p className="flex items-center gap-2 font-semibold text-foreground"><Lock className="w-4 h-4 text-accent" /> {state === "released" ? "Stream unavailable" : "Not available to watch yet"}</p>
                <p className="mt-2">{state === "released" ? "This movie has been officially released, but no verified playback link is available." : "Playback unlocks only after the official release is confirmed. Scheduled dates may change; streaming availability may vary."}</p>
              </div>
            )}
          </div>
        </div>
        {released && playingId === movie.imdbId && movie.imdbId && <div className="relative aspect-video bg-black rounded-xl overflow-hidden border border-border mt-8"><MoviePlayback imdbId={movie.imdbId} title={movie.title} /></div>}
      </div>
    </div>
  );
}
