import {
  FORMATS,
  GENRES,
  STATUSES,
  type BrowseFilters as Filters,
} from "@/lib/browse-filters";

export default function BrowseFilters({
  filters,
  update,
  manga = false,
}: {
  filters: Filters;
  update: (patch: Record<string, string>) => void;
  manga?: boolean;
}) {
  const options = FORMATS.filter((f) =>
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
  return (
    <fieldset className="flex flex-wrap gap-3 my-4 rounded-xl border border-border bg-card p-3">
      <legend className="px-1 text-xs text-muted-foreground">
        Filter titles
      </legend>
      <label className="text-xs text-muted-foreground">
        Genre
        <select
          aria-label="Genre"
          value={filters.genre}
          onChange={(e) => update({ genre: e.target.value })}
          className="block bg-muted rounded p-2 mt-1 text-foreground"
        >
          <option value="">All genres</option>
          {GENRES.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <label className="text-xs text-muted-foreground">
        Year
        <select
          aria-label="Release year"
          value={filters.year}
          onChange={(e) => update({ year: e.target.value })}
          className="block w-28 bg-muted rounded p-2 mt-1 text-foreground"
        >
          <option value="">Any year</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-muted-foreground">
        Status
        <select
          value={filters.status}
          onChange={(e) => update({ status: e.target.value })}
          className="block bg-muted rounded p-2 mt-1 text-foreground"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, " ").toLowerCase()}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-muted-foreground">
        Format
        <select
          value={filters.format}
          onChange={(e) => update({ format: e.target.value })}
          className="block bg-muted rounded p-2 mt-1 text-foreground"
        >
          <option value="">All formats</option>
          {options.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() =>
          update({ genre: "", year: "", status: "", format: "", q: "" })
        }
        className="self-end px-3 py-2 text-xs rounded border border-border"
      >
        Reset filters
      </button>
    </fieldset>
  );
}
