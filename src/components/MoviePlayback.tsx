import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchMovieByImdb } from "@/lib/tmdb";
import {
  canPlayMovie,
  movieReleaseState,
  formatReleaseDate,
} from "@/lib/release";
import AvailabilityBadge from "@/components/AvailabilityBadge";

export default function MoviePlayback({
  imdbId,
  title,
}: {
  imdbId: string;
  title: string;
}) {
  const {
    data: movie,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["movie-release", imdbId],
    queryFn: () => fetchMovieByImdb(imdbId),
    staleTime: 60 * 1000,
  });
  const playable = !!movie && canPlayMovie(movie);
  if (isLoading)
    return (
      <p role="status" className="p-8 text-sm text-muted-foreground">
        Checking official release…
      </p>
    );
  if (isError || !movie)
    return (
      <div role="alert" className="p-8 text-sm text-muted-foreground">
        <p>Could not verify this movie’s release. Playback is unavailable.</p>
        <button
          onClick={() => void refetch()}
          className="text-accent underline mt-3"
        >
          Try again
        </button>
      </div>
    );
  if (!playable)
    return (
      <div className="p-8 text-sm text-muted-foreground space-y-3">
        <AvailabilityBadge
          state={movieReleaseState(movie)}
          unavailable={movieReleaseState(movie) === "released"}
        />
        <p>Not available to watch yet</p>
        <p>Release: {formatReleaseDate(movie.releaseDate)}</p>
        <p>Official release and stream availability are checked separately.</p>
      </div>
    );
  return <MovieEmbed key={imdbId} imdbId={movie.imdbId!} title={title} />;
}

function MovieEmbed({ imdbId, title }: { imdbId: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (loaded || failed) return;
    const timer = setTimeout(() => setFailed(true), 30000);
    return () => clearTimeout(timer);
  }, [loaded, failed, attempt]);
  const retry = () => {
    setFailed(false);
    setLoaded(false);
    setAttempt((value) => value + 1);
  };
  if (failed)
    return (
      <div role="alert" className="p-8 text-sm text-muted-foreground space-y-3">
        <AvailabilityBadge state="released" unavailable />
        <p>
          This movie is officially released, but the embedded stream did not
          work. A release date does not guarantee a working stream.
        </p>
        <button onClick={retry} className="text-accent underline">
          Retry player
        </button>
      </div>
    );
  return (
    <div className="w-full h-full flex flex-col">
      {!loaded && (
        <p role="status" className="p-2 text-xs text-muted-foreground">
          Loading embedded player…
        </p>
      )}
      <iframe
        key={attempt}
        title={`Watch ${title}`}
        src={`https://proxy.garageband.rocks/embed/movie/${imdbId}`}
        className="w-full flex-1 min-h-0"
        allowFullScreen
        allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
      <div className="bg-black/85 p-2 text-xs text-white flex flex-wrap items-center justify-between gap-2">
        <span>
          Embedded player manages its own resume and subtitle settings.
        </span>
        <button onClick={() => setFailed(true)} className="underline">
          Playback not working?
        </button>
      </div>
    </div>
  );
}
