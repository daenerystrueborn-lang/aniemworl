export const WATCHLIST_KEY = "animeastral-watchlist-v1";
export type SavedStatus = "PLANNING" | "CURRENT" | "COMPLETED";
export interface SavedTitle {
  id: number;
  kind: "anime" | "manga" | "movie" | "tv";
  title: string;
  cover: string;
  status: SavedStatus;
  savedAt: number;
}
export function savedKey(item: Pick<SavedTitle, "id" | "kind">) {
  return `${item.kind}:${item.id}`;
}
export function parseWatchlist(raw: string | null): SavedTitle[] {
  try {
    const data = JSON.parse(raw || "[]");
    if (!Array.isArray(data)) return [];
    const seen = new Set<string>();
    return data
      .filter((item): item is SavedTitle => {
        if (
          !item ||
          !Number.isSafeInteger(item.id) ||
          item.id <= 0 ||
          !["anime", "manga", "movie", "tv"].includes(item.kind) ||
          typeof item.title !== "string" ||
          typeof item.cover !== "string" ||
          !["PLANNING", "CURRENT", "COMPLETED"].includes(item.status) ||
          !Number.isFinite(item.savedAt)
        )
          return false;
        const key = savedKey(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 500);
  } catch {
    return [];
  }
}
export function upsertSaved(items: SavedTitle[], item: SavedTitle) {
  return [
    item,
    ...items.filter((old) => savedKey(old) !== savedKey(item)),
  ].slice(0, 500);
}
