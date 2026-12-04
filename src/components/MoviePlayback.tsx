import { useQuery } from "@tanstack/react-query";
import { Lock, Loader2 } from "lucide-react";
import { fetchMovieByImdb } from "@/lib/tmdb";
import { canPlayMovie, formatReleaseDate } from "@/lib/release";

// Used by both movie entry points. No iframe is created until release is verified.
export default function MoviePlayback({ imdbId, title }: { imdbId: string; title: string }) {
  const { data: movie, isLoading, isError, refetch } = useQuery({
    queryKey: ["movie-release", imdbId],
    queryFn: () => fetchMovieByImdb(imdbId),
    staleTime: 60 * 1000,
  });
  if (isLoading) return <div role="status" className="aspect-video flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" /> Checking official release…</div>;
  if (isError || !movie) return <div role="alert" className="aspect-video flex flex-col items-center justify-center gap-3 p-4 text-sm text-muted-foreground"><p>Could not verify this movie’s release. Playback is unavailable.</p><button onClick={() => void refetch()} className="text-accent hover:underline">Try again</button></div>;
  if (!canPlayMovie(movie)) return <div className="aspect-video flex flex-col items-center justify-center gap-3 p-4 text-center text-sm text-muted-foreground"><Lock className="w-7 h-7 text-accent" /><p className="font-semibold text-foreground">Not available to watch yet</p><p>Release: {formatReleaseDate(movie.releaseDate)}</p><p>Playback unlocks after the official release is confirmed. Streaming availability may vary.</p></div>;
  return <iframe title={`Watch ${title}`} src={`https://proxy.garageband.rocks/embed/movie/${movie.imdbId}`} className="absolute inset-0 w-full h-full" allowFullScreen allow="autoplay; fullscreen; picture-in-picture; encrypted-media" />;
}
