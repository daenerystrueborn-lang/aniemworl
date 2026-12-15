import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Loader2, Star } from "lucide-react";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { browseMedia } from "@/lib/browse-media";
import { canPlayAnime, animeReleaseState } from "@/lib/release";
import BrowseFilters from "@/components/BrowseFilters";
import AvailabilityBadge from "@/components/AvailabilityBadge";
import SaveTitleButton from "@/components/SaveTitleButton";
import AdultContentGate, { useAdultAccess } from "@/components/AdultContentGate";
import { isAdultTitle } from "@/lib/adult-content";

export default function AnimePage() {
  const { filters, input, setInput, update } = useUrlFilters();
  const { allowed: hasAdultAccess, confirm: confirmAdultAccess } = useAdultAccess();
  const effective = {
    ...filters,
    type: "ANIME" as const,
    format: ["MANGA", "NOVEL", "ONE_SHOT"].includes(filters.format)
      ? ""
      : filters.format,
  };
  const requiresAdultCategoryAccess = [effective.genre, effective.tag].some(
    (category) => category.toLocaleLowerCase() === "hentai",
  );
  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["anime-browse", effective],
    queryFn: () => browseMedia(effective),
    staleTime: 5 * 60 * 1000,
    enabled: !requiresAdultCategoryAccess || hasAdultAccess,
  });
  const items = data?.items ?? [];
  const adultResults = items.some(isAdultTitle);
  const visibleItems = hasAdultAccess ? items : items.filter((item) => !isAdultTitle(item));
  const goToPage = (page: number) => {
    update({ page: page <= 1 ? "" : String(page) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <div className="min-h-screen bg-background pt-24 pb-20 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold">Browse Anime</h1>
        <p className="text-sm text-muted-foreground mt-2">
          Find anime series and anime movies. Filters are saved in the URL so
          you can share this view.
        </p>
        <label className="block text-sm mt-5 max-w-md">
          Search anime
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search titles…"
            className="block mt-1 w-full rounded-lg bg-muted border border-border p-3"
          />
        </label>
        <div className="flex flex-wrap gap-2 mt-4">
          <button
            aria-pressed={!effective.format && !effective.status}
            onClick={() => update({ status: "", format: "" })}
            className="border border-border rounded-lg px-3 py-2 text-sm"
          >
            All anime
          </button>
          <button
            aria-pressed={effective.status === "RELEASING"}
            onClick={() => update({ status: "RELEASING" })}
            className="border border-border rounded-lg px-3 py-2 text-sm"
          >
            Airing now
          </button>
          <button
            aria-pressed={effective.format === "MOVIE"}
            onClick={() => update({ format: "MOVIE" })}
            className="border border-border rounded-lg px-3 py-2 text-sm"
          >
            Anime Movies
          </button>
          <button
            aria-pressed={effective.status === "NOT_YET_RELEASED"}
            onClick={() => update({ status: "NOT_YET_RELEASED" })}
            className="border border-border rounded-lg px-3 py-2 text-sm"
          >
            Coming soon
          </button>
        </div>
        <BrowseFilters filters={effective} update={update} />
        {requiresAdultCategoryAccess && !hasAdultAccess ? (
          <AdultContentGate onConfirm={confirmAdultAccess} backHref="/home" />
        ) : (
          <>
            {adultResults && !hasAdultAccess && (
              <AdultContentGate onConfirm={confirmAdultAccess} backHref="/anime" />
            )}
            {isLoading ? (
          <div
            role="status"
            className="py-20 flex justify-center gap-2 text-muted-foreground"
          >
            <Loader2 className="w-5 h-5 animate-spin" />
            Loading titles…
          </div>
        ) : isError ? (
          <div role="alert" className="py-12 text-muted-foreground">
            Could not load anime.{" "}
            <button
              onClick={() => void refetch()}
              className="text-accent underline"
            >
              Try again
            </button>
          </div>
        ) : !visibleItems.length ? (
          <p className="py-12 text-muted-foreground">
            {adultResults && !hasAdultAccess
              ? "Adult results are hidden until you confirm that you are 18 or older."
              : "No anime match these filters. Try clearing a filter."}
          </p>
        ) : (
          <>
            <p role="status" className="text-xs text-muted-foreground mb-4">
              {visibleItems.length} titles shown
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {visibleItems.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-border bg-card overflow-hidden"
                >
                  <Link href={`/wiki/${item.id}`} className="block group">
                    <div className="aspect-[2/3] bg-muted overflow-hidden">
                      {item.cover && (
                        <img
                          src={item.cover}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      )}
                    </div>
                    <h2 className="text-sm font-semibold px-3 mt-3 line-clamp-2">
                      {item.title}
                    </h2>
                  </Link>
                  <div className="p-3 space-y-2">
                    <p className="text-xs text-muted-foreground">
                      {item.year || "Year TBA"} · {item.format}
                      {item.score ? (
                        <span className="inline-flex ml-2 items-center gap-1">
                          <Star className="w-3 h-3" />
                          {(item.score / 10).toFixed(1)}
                        </span>
                      ) : (
                        ""
                      )}
                    </p>
                    <AvailabilityBadge state={animeReleaseState(item)} />
                    <Link
                      href={
                        canPlayAnime(item)
                          ? `/watch/${item.id}`
                          : `/wiki/${item.id}`
                      }
                      className="block text-center text-xs text-accent underline py-1"
                    >
                      {canPlayAnime(item)
                        ? "Watch / Check stream"
                        : "View details"}
                    </Link>
                    <SaveTitleButton
                      item={{
                        id: item.id,
                        kind: "anime",
                        title: item.title,
                        cover: item.cover,
                      }}
                    />
                  </div>
                </article>
              ))}
            </div>
            <div className="flex items-center justify-center gap-4 mt-8 text-sm">
              <button
                disabled={filters.page <= 1}
                onClick={() => goToPage(filters.page - 1)}
                className="border border-border rounded px-3 py-2 disabled:opacity-40"
              >
                Previous
              </button>
              <span role="status">Page {filters.page}</span>
              <button
                disabled={!data?.hasNextPage}
                onClick={() => goToPage(filters.page + 1)}
                className="border border-border rounded px-3 py-2 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
