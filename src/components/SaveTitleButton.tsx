import { useState } from "react";
import { Bookmark, Check } from "lucide-react";
import { useWatchlist } from "@/hooks/useWatchlist";
import { useAuth } from "@/lib/auth-context";
import { savedKey, type SavedTitle } from "@/lib/watchlist";

export default function SaveTitleButton({
  item,
}: {
  item: Omit<SavedTitle, "status" | "savedAt">;
}) {
  const { items, save, remove } = useWatchlist();
  const { isLoggedIn, isLoading, getEntry, saveEntry } = useAuth();
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const saved = items.some((old) => savedKey(old) === savedKey(item));
  const libraryEntry = item.kind === "anime" ? getEntry(item.id) : undefined;

  async function syncToLibrary() {
    if (item.kind !== "anime" || !isLoggedIn || isLoading || libraryEntry || syncing) return;
    setError("");
    setSyncing(true);
    try {
      await saveEntry(item.id, "PLANNING", item.title, item.cover, "ANIME");
    } catch {
      setError("Saved on this device, but AniList Library sync failed. Please try again.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleClick() {
    if (syncing) return;
    setError("");
    try {
      if (saved) {
        remove(savedKey(item));
        return;
      }
      save(item);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save title.");
      return;
    }

    // Keep the browser watchlist for everyone, and sync planned anime to the
    // signed-in AniList library so it also appears in Profile > My List.
    if (item.kind === "anime" && isLoggedIn && !libraryEntry) await syncToLibrary();
  }

  const label = syncing
    ? "Saving to AniList Library…"
    : saved && libraryEntry
      ? "In AniList Library"
      : saved
        ? "Saved to Watchlist"
        : "Plan to Watch";

  return (
    <div className="mt-2">
      <button
        type="button"
        aria-pressed={saved}
        aria-label={`${saved ? "Remove" : "Save"} ${item.title} ${saved ? "from" : "to"} watchlist`}
        onClick={() => void handleClick()}
        disabled={syncing}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-foreground w-full disabled:opacity-60"
      >
        {saved ? (
          <Check className="w-3.5 h-3.5" />
        ) : (
          <Bookmark className="w-3.5 h-3.5" />
        )}
        {label}
      </button>
      {item.kind === "anime" && !isLoggedIn && saved && (
        <p className="mt-1 text-[10px] text-muted-foreground">
          Sign in with AniList to sync this plan to your Library.
        </p>
      )}
      {item.kind === "anime" && isLoggedIn && !isLoading && saved && !libraryEntry && (
        <button
          type="button"
          onClick={() => void syncToLibrary()}
          disabled={syncing}
          className="mt-1 w-full text-[10px] text-accent underline disabled:opacity-60"
        >
          {syncing ? "Syncing to AniList Library…" : "Sync to AniList Library"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-400 mt-2">
          {error}
        </p>
      )}
    </div>
  );
}
