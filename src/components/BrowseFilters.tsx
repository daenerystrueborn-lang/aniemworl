import { X } from "lucide-react";
import {
  EPISODE_RANGES,
  FORMATS,
  GENRE_OPTIONS,
  RATINGS,
  SEASONS,
  SORTS,
  STATUSES,
  type BrowseFilters as Filters,
} from "@/lib/browse-filters";
import FilterBar, { type FilterField } from "@/components/FilterBar";

const SEASON_LABELS: Record<string, string> = {
  WINTER: "Winter",
  SPRING: "Spring",
  SUMMER: "Summer",
  FALL: "Fall",
};

export default function BrowseFilters({
  filters,
  update,
  manga = false,
}: {
  filters: Filters;
  update: (patch: Record<string, string>) => void;
  manga?: boolean;
}) {
  const formats = FORMATS.filter((f) =>
    manga
      ? ["MANGA", "NOVEL", "ONE_SHOT"].includes(f)
      : !["MANGA", "NOVEL", "ONE_SHOT"].includes(f),
  );
  const years = [
    ...new Set([
      ...(filters.year ? [+filters.year] : []),
      ...Array.from(
        { length: new Date().getUTCFullYear() - 1939 + 5 },
        (_, i) => new Date().getUTCFullYear() + 5 - i,
      ),
    ]),
  ].sort((a, b) => b - a);

  const fields: FilterField[] = [
    {
      key: "genre",
      label: "Genre",
      allLabel: "All genres",
      options: GENRE_OPTIONS.filter((genre) => genre.value !== "Hentai").map((genre) => ({
        value: genre.value,
        label: genre.label,
        group: genre.group,
      })),
    },
    {
      key: "year",
      label: "Release year",
      allLabel: "Any year",
      options: years.map((year) => ({ value: String(year), label: String(year) })),
    },
    ...(manga
      ? []
      : [
          {
            key: "season",
            label: "Season",
            allLabel: "Any season",
            options: SEASONS.map((season) => ({
              value: season,
              label: SEASON_LABELS[season] || season,
            })),
          },
        ]),
    {
      key: "status",
      label: "Status",
      allLabel: "All statuses",
      options: STATUSES.map((status) => ({
        value: status,
        label: status.replace(/_/g, " ").toLowerCase(),
      })),
    },
    {
      key: "format",
      label: "Format",
      allLabel: "All formats",
      options: formats.map((format) => ({ value: format, label: format })),
    },
    {
      key: "rating",
      label: "Minimum rating",
      allLabel: "Any rating",
      options: RATINGS,
    },
    ...(manga
      ? []
      : [
          {
            key: "episodes",
            label: "Episode count",
            allLabel: "Any length",
            options: EPISODE_RANGES,
          },
        ]),
    {
      key: "sort",
      label: "Sort by",
      allLabel: "Default",
      options: SORTS,
    },
  ];

  const chips = [
    { key: "genre", label: filters.genre },
    { key: "tag", label: filters.tag },
  ].filter((chip) => chip.label);

  return (
    <>
      <FilterBar
        legend="Filter titles"
        fields={fields}
        values={{
          genre: filters.genre,
          year: filters.year,
          season: filters.season,
          status: filters.status,
          format: filters.format,
          rating: filters.rating,
          episodes: filters.episodes,
          sort: filters.sort,
        }}
        update={update}
        reset={() =>
          update({
            q: "",
            genre: "",
            tag: "",
            year: "",
            season: "",
            status: "",
            format: "",
            rating: "",
            episodes: "",
            sort: "",
          })
        }
      />
      {chips.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1.5 bg-accent/15 border border-accent/30 text-accent text-xs font-semibold px-3 py-1 rounded-full"
            >
              {chip.key === "tag" ? `Tag: ${chip.label}` : chip.label}
              <button
                aria-label={`Remove ${chip.key} filter`}
                onClick={() => update({ [chip.key]: "" })}
                className="hover:text-accent/70 transition-colors ml-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </>
  );
}
