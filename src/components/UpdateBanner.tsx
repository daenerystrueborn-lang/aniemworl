import { useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { reloadForFreshAssets } from "@/lib/lazy-with-retry";
import { useBuildUpdate } from "@/hooks/useBuildUpdate";

/**
 * A tab left open across a deploy keeps working, but its files no longer match
 * the live site. This offers the refresh at a moment the visitor chooses,
 * instead of letting the next Back press land on a page that cannot load.
 */
export default function UpdateBanner() {
  const stale = useBuildUpdate();
  const [dismissed, setDismissed] = useState(false);
  if (!stale || dismissed) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-[997] border-t border-border bg-card/95 px-3 py-2 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 text-xs">
        <p className="min-w-0 text-muted-foreground">
          A newer version of Animeastral is ready, refresh so pages keep opening
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => reloadForFreshAssets(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-foreground"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            aria-label="Dismiss update notice"
            onClick={() => setDismissed(true)}
            className="rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
