import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { Star } from "lucide-react";
import {
  CATALOG_FORMATS,
  CATALOG_GENRES,
  CATALOG_RATINGS,
  CATALOG_SORTS,
  CATALOG_STATUSES,
  fetchCatalog,
  parseCatalogFilters,
} from "@/lib/tmdb";
import { updateSearch } from "@/lib/browse-filters";
import { formatReleaseDate } from "@/lib/release";
import FilterBar, { type FilterField } from "@/components/FilterBar";
import SaveTitleButton from "@/components/SaveTitleButton";

export default function MoviesPage() {
  const raw = useSearch();
  const [location, navigate] = useLocation();
  const filters = parseCatalogFilters(raw);
  const { q, page } = filters;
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
    queryKey: ["catalog", filters],
    queryFn: () => fetchCatalog(filters),
    staleTime: 5 * 60 * 1000,
  });
  const years = Array.from(
    { length: new Date().getUTCFullYear() - 1899 + 5 },
    (_, i) => new Date().getUTCFullYear() + 5 - i,
  );
  const fields: FilterField[] = [
    { key: "format", label: "Format", allLabel: "Movies & TV", options: CATALOG_FORMATS },
    {
      key: "genre",
      label: "Genre",
      allLabel: "All genres",
      options: CATALOG_GENRES.map((genre) => ({ value: genre.name, label: genre.name })),
    },
    {
      key: "year",
      label: "Release year",
      allLabel: "Any year",
      options: years.map((year) => ({ value: String(year), label: String(year) })),
    },
    { key: "rating", label: "Minimum rating", allLabel: "Any rating", options: CATALOG_RATINGS },
    { key: "status", label: "Release schedule", allLabel: "All dates", options: CATALOG_STATUSES },
    { key: "sort", label: "Sort by", allLabel: "Most popular", options: CATALOG_SORTS },
  ];
  const goToPage = (target: number) => {
    update({ page: String(target) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <div className="min-h-screen pt-24 pb-20 px-4 max-w-7xl mx-auto">
      <h1 className="text-3xl font-bold">Movies &amp; TV Shows</h1>
      <p className="text-sm text-muted-foreground mt-2">
        Discover movies and TV series of all kinds. Official release and
        stream availability are verified separately on each detail page.
      </p>
      <label className="block text-sm mt-5 max-w-md">
        Search movies and TV shows
        <input
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search titles…"
          className="block mt-1 w-full rounded-lg bg-muted border border-border p-3"
        />
      </label>
      <FilterBar
        legend="Filter titles"
        fields={fields}
        values={{
          format: filters.format,
          genre: filters.genre,
          year: filters.year,
          rating: filters.rating,
          status: filters.status,
          sort: filters.sort,
        }}
        update={update}
        reset={() =>
          update({ q: "", format: "", genre: "", year: "", rating: "", status: "", sort: "" })
        }
      />
      {q && (
        <p className="text-xs text-muted-foreground mb-4">
          Genre, year, rating and schedule filters apply to each search result
          page. Use Next to browse more matches.
        </p>
      )}
      {isLoading ? (
        <p role="status" className="py-16 text-muted-foreground">
          Loading titles…
        </p>
      ) : isError ? (
        <p role="alert" className="py-16 text-muted-foreground">
          Could not load titles.{" "}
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
              No matching titles on this page. Try another page or clear a
              filter.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {data.results.map((item) => (
                <article
                  key={`${item.mediaType}:${item.id}`}
                  className="rounded-xl border border-border bg-card overflow-hidden"
                >
                  <Link
                    href={item.mediaType === "tv" ? `/tv/${item.id}` : `/movies/${item.id}`}
                    className="block"
                  >
                    <div className="relative aspect-[2/3] bg-muted">
                      {item.poster && (
                        <img
                          src={item.poster}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      )}
                      <span className="absolute top-1.5 left-1.5 bg-accent/90 text-accent-foreground text-[9px] font-bold px-1.5 py-0.5 rounded-full">
                        {item.mediaType === "tv" ? "TV" : "Movie"}
                      </span>
                      {item.rating && (
                        <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 bg-black/75 text-yellow-400 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                          <Star className="w-2.5 h-2.5 fill-yellow-400" />
                          {item.rating.toFixed(1)}
                        </span>
                      )}
                    </div>
                    <div className="px-3 pt-3">
                      <h2 className="text-sm font-semibold line-clamp-2">
                        {item.title}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatReleaseDate(item.releaseDate)}
                      </p>
                      <p className="text-xs text-accent mt-2">View details</p>
                    </div>
                  </Link>
                  <div className="p-3">
                    <SaveTitleButton
                      item={{
                        id: item.id,
                        kind: item.mediaType === "tv" ? "tv" : "movie",
                        title: item.title,
                        cover: item.poster,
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
              onClick={() => goToPage(page - 1)}
              className="border border-border rounded px-3 py-2 disabled:opacity-40"
            >
              Previous
            </button>
            <span role="status">
              Page {page} of {data?.pages || 1}
            </span>
            <button
              disabled={page >= (data?.pages || 1)}
              onClick={() => goToPage(page + 1)}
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
