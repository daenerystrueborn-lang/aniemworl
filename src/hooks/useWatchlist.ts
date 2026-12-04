import { useMemo, useSyncExternalStore } from "react";
import {
  WATCHLIST_KEY,
  parseWatchlist,
  savedKey,
  upsertSaved,
  type SavedTitle,
  type SavedStatus,
} from "@/lib/watchlist";
const EVENT = "animeastral-watchlist-change";
function snapshot() {
  try {
    return localStorage.getItem(WATCHLIST_KEY);
  } catch {
    return null;
  }
}
function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === WATCHLIST_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, listener);
  };
}
function write(items: SavedTitle[]) {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(items));
  } catch {
    throw new Error(
      "Could not save your list. Check browser storage permissions or free up space.",
    );
  }
  window.dispatchEvent(new Event(EVENT));
}
export function useWatchlist() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const items = useMemo(() => parseWatchlist(raw), [raw]);
  return {
    items,
    save: (item: Omit<SavedTitle, "status" | "savedAt">) =>
      write(
        upsertSaved(parseWatchlist(snapshot()), {
          ...item,
          status: "PLANNING",
          savedAt: Date.now(),
        }),
      ),
    remove: (key: string) =>
      write(
        parseWatchlist(snapshot()).filter((item) => savedKey(item) !== key),
      ),
    setStatus: (key: string, status: SavedStatus) =>
      write(
        parseWatchlist(snapshot()).map((item) =>
          savedKey(item) === key ? { ...item, status } : item,
        ),
      ),
  };
}
