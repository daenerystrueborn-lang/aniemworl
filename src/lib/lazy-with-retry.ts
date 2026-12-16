import { lazy, type ComponentType } from "react";

/**
 * Route pages are code-split, so each page is its own hashed file
 * (`/assets/watch-CwucUnGl.js`). Whenever the site is redeployed those file
 * names change. A browser holding the previous `index.html` — or a request
 * that gets cut off mid-download — then asks for a file that no longer exists
 * and the dynamic import rejects:
 *
 *   Chrome:  Failed to fetch dynamically imported module: …/assets/watch-…js
 *   Safari:  Importing a module script failed.
 *   Firefox: error loading dynamically imported module
 *
 * React reports that rejection as a render error, which is what used to turn
 * into the generic "This page could not load" screen even though the visitor's
 * connection was fine. Missing module files can only be fixed by fetching
 * fresh HTML, so this module retries the import and then reloads the page once
 * with a cache-busting marker.
 */

export const ASSET_RELOAD_MARKER = "animeastral-asset-reload";
export const ASSET_RELOAD_PARAM = "_v";

/**
 * A reload is worth retrying once per deploy, not once per tab: a visitor who
 * keeps a tab open all evening should still recover from the *next* deploy
 * without a manual refresh, while a permanently broken deploy cannot loop.
 */
export const ASSET_RELOAD_COOLDOWN_MS = 30_000;

export function isStaleAssetError(error: unknown): boolean {
  const message =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? "");
  return /dynamically imported module|importing a module script failed|error loading dynamically imported module|chunkloaderror|loading chunk \d+ failed|loading css chunk/i.test(
    message,
  );
}

export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message ? `${error.name}: ${error.message}` : error.name;
  }
  return String(error ?? "Unknown error");
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

export function shouldAttemptReload(marker: string | null, now = Date.now()): boolean {
  if (!marker) return true;
  const attemptedAt = Number(marker);
  if (!Number.isFinite(attemptedAt)) return false;
  return now - attemptedAt >= ASSET_RELOAD_COOLDOWN_MS;
}

function readReloadMarker(): string | null {
  try {
    return sessionStorage.getItem(ASSET_RELOAD_MARKER);
  } catch {
    // Storage blocked: treat it as "not attempted" so the reload still happens.
    return null;
  }
}

export function clearAssetReloadMarker() {
  try {
    sessionStorage.removeItem(ASSET_RELOAD_MARKER);
  } catch {
    /* storage is optional */
  }
}

/**
 * Reload the page so the browser re-fetches `index.html` and the current
 * hashed asset names. Automatic callers get one attempt per cooldown window so
 * a genuinely broken deploy cannot trap the visitor in a reload loop; a visitor
 * pressing the button themselves passes `force`.
 */
export function reloadForFreshAssets(force = false): boolean {
  if (typeof window === "undefined") return false;
  if (!force && !shouldAttemptReload(readReloadMarker())) return false;
  try {
    sessionStorage.setItem(ASSET_RELOAD_MARKER, String(Date.now()));
  } catch {
    /* storage is optional */
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(ASSET_RELOAD_PARAM, String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
  return true;
}

/** Import a route module, retrying transient asset failures. */
export async function importRouteWithRetry<T>(
  loader: () => Promise<T>,
  retries = 2,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const module = await loader();
      // A route chunk loaded, so the cached HTML is in step with the deploy.
      clearAssetReloadMarker();
      return module;
    } catch (error) {
      lastError = error;
      if (!isStaleAssetError(error)) throw error;
      if (attempt < retries) await delay(250 * (attempt + 1));
    }
  }
  throw lastError;
}

/**
 * `lazy()` with retries, plus a single automatic recovery from a stale deploy.
 * While the reload is in flight the component stays suspended, so React never
 * shows an error page for a problem a refresh fixes.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  retries = 2,
) {
  return lazy(async () => {
    try {
      return await importRouteWithRetry(loader, retries);
    } catch (error) {
      if (isStaleAssetError(error) && reloadForFreshAssets()) {
        return await new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  });
}
