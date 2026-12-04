import { useState } from "react";
import { Bookmark, Check } from "lucide-react";
import { useWatchlist } from "@/hooks/useWatchlist";
import { savedKey, type SavedTitle } from "@/lib/watchlist";
export default function SaveTitleButton({
  item,
}: {
  item: Omit<SavedTitle, "status" | "savedAt">;
}) {
  const { items, save, remove } = useWatchlist();
  const [error, setError] = useState("");
  const saved = items.some((old) => savedKey(old) === savedKey(item));
  return (
    <div className="mt-2">
      <button
        type="button"
        aria-pressed={saved}
        aria-label={`${saved ? "Remove" : "Save"} ${item.title} ${saved ? "from" : "to"} watchlist`}
        onClick={() => {
          try {
            if (saved) remove(savedKey(item));
            else save(item);
            setError("");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not save title.");
          }
        }}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-foreground w-full"
      >
        {saved ? (
          <Check className="w-3.5 h-3.5" />
        ) : (
          <Bookmark className="w-3.5 h-3.5" />
        )}
        {saved ? "Saved to Watchlist" : "Plan to Watch"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-400 mt-2">
          {error}
        </p>
      )}
    </div>
  );
}
