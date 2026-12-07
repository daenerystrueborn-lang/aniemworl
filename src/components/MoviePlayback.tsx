import { useQuery } from "@tanstack/react-query";
import { fetchMovieByImdb } from "@/lib/tmdb";
import { movieEmbedUrl } from "@/lib/embed";
import {
  canPlayMovie,
  movieReleaseState,
  formatReleaseDate,
} from "@/lib/release";
import AvailabilityBadge from "@/components/AvailabilityBadge";
import EmbedPlayer from "@/components/EmbedPlayer";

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
  return <EmbedPlayer key={imdbId} src={movieEmbedUrl(movie.imdbId!)} title={title} />;
}
