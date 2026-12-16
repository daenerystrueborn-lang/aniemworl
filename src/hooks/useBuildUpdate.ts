import { useEffect, useState } from "react";

/** Build id baked into this bundle, or "" in dev where no version file exists. */
export const RUNNING_BUILD_ID: string = String(
  import.meta.env.VITE_BUILD_ID ?? "",
);

export type BuildCheck = { stale: boolean; checkedAt: number };

/**
 * Watches `/version.json` for a newer deploy.
 *
 * A tab that has been open for a long time is the dangerous case: the visitor
 * presses Back, the browser fetches a document whose hashed files were replaced
 * by a deploy in the meantime, and the page fails. Checking when the tab becomes
 * visible again (and every few minutes while it is) turns that into an optional
 * "a newer version is ready" prompt while everything still works.
 */
export function useBuildUpdate(pollMs = 180_000) {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (!RUNNING_BUILD_ID) return;
    let cancelled = false;

    const check = async () => {
      try {
        const base = import.meta.env.BASE_URL || "/";
        const response = await fetch(`${base}version.json?_=${Date.now()}`, {
          cache: "no-store",
        });
        if (!response.ok) return;
        const data: unknown = await response.json();
        const build = (data as { build?: unknown } | null)?.build;
        if (!cancelled && typeof build === "string" && build && build !== RUNNING_BUILD_ID) {
          setStale(true);
        }
      } catch {
        // Offline or blocked: the next focus/visibility signal tries again.
      }
    };

    const onForeground = () => {
      if (document.visibilityState === "visible") void check();
    };

    const timer = setInterval(() => void check(), pollMs);
    document.addEventListener("visibilitychange", onForeground);
    window.addEventListener("focus", onForeground);
    window.addEventListener("online", onForeground);
    void check();

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onForeground);
      window.removeEventListener("focus", onForeground);
      window.removeEventListener("online", onForeground);
    };
  }, [pollMs]);

  return stale;
}
