export interface FilterOption {
  value: string;
  label: string;
  group?: string;
}

export interface FilterField {
  key: string;
  label: string;
  allLabel: string;
  options: FilterOption[];
}

/** Grouped options keep their order; ungrouped options are listed first. */
function groupOptions(options: FilterOption[]) {
  const groups = new Map<string, FilterOption[]>();
  for (const option of options) {
    const name = option.group || "";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(option);
  }
  return [...groups.entries()].sort(([a], [b]) => (a ? 1 : 0) - (b ? 1 : 0));
}

/**
 * The filter row shared by Browse, Wiki and Movies & TV so every catalog
 * offers the same controls. Each catalog supplies its own options.
 */
export default function FilterBar({
  legend,
  fields,
  values,
  update,
  reset,
}: {
  legend: string;
  fields: FilterField[];
  values: Record<string, string>;
  update: (patch: Record<string, string>) => void;
  reset: () => void;
}) {
  return (
    <fieldset className="flex flex-wrap gap-3 my-4 rounded-xl border border-border bg-card p-3">
      <legend className="px-1 text-xs text-muted-foreground">{legend}</legend>
      {fields.map((field) => (
        <label key={field.key} className="text-xs text-muted-foreground">
          {field.label}
          <select
            aria-label={field.label}
            value={values[field.key] ?? ""}
            onChange={(e) => update({ [field.key]: e.target.value })}
            className="block bg-muted rounded p-2 mt-1 text-foreground"
          >
            <option value="">{field.allLabel}</option>
            {groupOptions(field.options).map(([group, options]) =>
              group ? (
                <optgroup key={group} label={group}>
                  {options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              ) : (
                options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))
              ),
            )}
          </select>
        </label>
      ))}
      <button
        type="button"
        onClick={reset}
        className="self-end px-3 py-2 text-xs rounded border border-border"
      >
        Reset filters
      </button>
    </fieldset>
  );
}
