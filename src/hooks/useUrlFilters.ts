import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { parseFilters, updateSearch } from "@/lib/browse-filters";

export function useUrlFilters() {
  const raw = useSearch();
  const [location, navigate] = useLocation();
  const filters = parseFilters(raw);
  const [input, setInput] = useState(filters.q);
  useEffect(() => {
    setInput(filters.q);
  }, [filters.q]);
  useEffect(() => {
    const params = new URLSearchParams(raw);
    const patch: Record<string, string> = {};
    if (params.get("genre")?.toLocaleLowerCase() === "hentai") patch.genre = "";
    if (params.get("tag")?.toLocaleLowerCase() === "hentai") patch.tag = "";
    if (Object.keys(patch).length)
      navigate(`${location.split("?")[0]}${updateSearch(raw, patch)}`, { replace: true });
  }, [raw, location, navigate]);
  // Changing any filter starts again from the first page.
  const update = (patch: Record<string, string>, replace = false) => {
    const next = "page" in patch ? patch : { ...patch, page: "" };
    if (Object.prototype.hasOwnProperty.call(patch, "q")) setInput(patch.q);
    navigate(`${location.split("?")[0]}${updateSearch(raw, next)}`, {
      replace,
    });
  };
  // Cancel pending edits on navigation/filter changes; back/forward remains authoritative.
  useEffect(() => {
    if (input === filters.q) return;
    const timer = setTimeout(() => update({ q: input }, true), 350);
    return () => clearTimeout(timer);
  }, [input, raw, location]);
  return { filters, input, setInput, update };
}
