import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { fetchMovieCatalog, MOVIE_GENRES } from "@/lib/tmdb";
import { updateSearch } from "@/lib/browse-filters";
import { formatReleaseDate } from "@/lib/release";
import SaveTitleButton from "@/components/SaveTitleButton";

export default function MoviesPage() {
  const raw = useSearch();
  const [location, navigate] = useLocation();
  const params = new URLSearchParams(raw);
  const q = (params.get("q") || "").slice(0, 200);
  const year = /^\d{4}$/.test(params.get("year") || "")
    ? params.get("year")!
    : "";
  const genre = MOVIE_GENRES.some((g) => g.id === params.get("genre"))
    ? params.get("genre")!
    : "";
  const status = ["upcoming", "past"].includes(params.get("status") || "")
    ? params.get("status")!
    : "";
  const page = Math.min(
    500,
    Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1),
  );
  const [input, setInput] = useState(q);
  useEffect(() => {
    setInput(q);
  }, [q]);
  const update = (patch: Record<string, string>, replace = false) => {
    if (Object.prototype.hasOwnProperty.call(patch, "q")) setInput(patch.q);
    navigate(
      `${location.split("?")[0]}${updateSearch(raw, { page: "", ...patch })}`,
      { replace },
    );
  };
  useEffect(() => {
    if (q === input) return;
    const timer = setTimeout(() => update({ q: input }, true), 350);
    return () => clearTimeout(timer);
  }, [input, raw, location]);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["movie-catalog", q, year, genre, status, page],
    queryFn: () => fetchMovieCatalog({ q, year, genre, status, page }),
    staleTime: 5 * 60 * 1000,
  });
  const years = Array.from(
    { length: new Date().getUTCFullYear() - 1899 + 5 },
    (_, i) => new Date().getUTCFullYear() + 5 - i,
  );
  return (
    <div className="min-h-screen pt-24 pb-20 px-4 max-w-7xl mx-auto">
      <h1 className="text-3xl font-bold">Movies</h1>
      <p className="text-sm text-muted-foreground mt-2">
        Discover movies of all kinds. Official release and stream availability
        are verified separately on each detail page.
      </p>
      <label className="block text-sm mt-5 max-w-md">
        Search movies
        <input
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="block mt-1 w-full rounded-lg bg-muted border border-border p-3"
        />
      </label>
      <fieldset className="flex flex-wrap gap-3 border border-border rounded-xl p-3 my-5">
        <legend className="text-xs px-1">Filter movies</legend>
        <label className="text-xs">
          Year
          <select
            value={year}
            onChange={(e) => update({ year: e.target.value })}
            className="block mt-1 bg-muted p-2 rounded"
          >
            <option value="">All years</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="text-xs">
          Genre
          <select
            value={genre}
            onChange={(e) => update({ genre: e.target.value })}
            className="block mt-1 bg-muted p-2 rounded"
          >
            <option value="">All genres</option>
            {MOVIE_GENRES.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs">
          Release schedule
          <select
            value={status}
            onChange={(e) => update({ status: e.target.value })}
            className="block mt-1 bg-muted p-2 rounded"
          >
            <option value="">All dates</option>
            <option value="upcoming">Coming soon</option>
            <option value="past">Release date passed</option>
          </select>
        </label>
        <button
          onClick={() => update({ q: "", genre: "", year: "", status: "" })}
          className="self-end text-xs underline p-2"
        >
          Reset filters
        </button>
      </fieldset>
      {q && (
        <p className="text-xs text-muted-foreground mb-4">
          Genre and schedule filters apply to each search result page. Use Next
          to browse more matches.
        </p>
      )}
      {isLoading ? (
        <p role="status" className="py-16 text-muted-foreground">
          Loading movies…
        </p>
      ) : isError ? (
        <p role="alert" className="py-16 text-muted-foreground">
          Could not load movies.{" "}
          <button
            onClick={() => void refetch()}
            className="text-accent underline"
          >
            Try again
          </button>
        </p>
      ) : (
        <>
          {!data?.results.length ? (
            <p className="py-12 text-muted-foreground">
              No matching movies on this page. Try another page or clear a
              filter.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {data.results.map((movie) => (
                <article
                  key={movie.id}
                  className="rounded-xl border border-border bg-card overflow-hidden"
                >
                  <Link href={`/movies/${movie.id}`} className="block">
                    <div className="aspect-[2/3] bg-muted">
                      {movie.poster && (
                        <img
                          src={movie.poster}
                          alt={movie.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="px-3 pt-3">
                      <h2 className="text-sm font-semibold line-clamp-2">
                        {movie.title}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatReleaseDate(movie.releaseDate)}
                      </p>
                      <p className="text-xs text-accent mt-2">View details</p>
                    </div>
                  </Link>
                  <div className="p-3">
                    <SaveTitleButton
                      item={{
                        id: movie.id,
                        kind: "movie",
                        title: movie.title,
                        cover: movie.poster,
                      }}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="flex items-center gap-4 mt-6 text-sm">
            <button
              disabled={page <= 1}
              onClick={() => update({ page: String(page - 1) })}
              className="border border-border rounded px-3 py-2 disabled:opacity-40"
            >
              Previous
            </button>
            <span role="status">
              Page {page} of {data?.pages || 1}
            </span>
            <button
              disabled={page >= (data?.pages || 1)}
              onClick={() => update({ page: String(page + 1) })}
              className="border border-border rounded px-3 py-2 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
}
