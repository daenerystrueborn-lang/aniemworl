# Discovery, watchlist, and playback improvements

## Catalogs and rankings

- **Anime Movies** means AniList anime films, on both Home and Rankings. Those sections link to anime-film browsing (`/anime?format=MOVIE`).
- **Movies** in navigation is the general TMDB catalog, with detail pages at `/movies/:id`.
- The real application entry point is `src/main.tsx` → `src/App.tsx`. The root `App.tsx` re-exports that implementation to prevent divergent route tables.
- Rankings calculate the year and winter/spring/summer/fall season from the current UTC date instead of a hardcoded season. Category, sort, and timeframe selections are shareable URLs.

## Browsing and search

- Anime and Wiki URLs preserve search, genre/tag, year, release status, and format. Wiki additionally preserves anime/manga type.
- Invalid values are ignored. Manga-only formats are not sent as anime formats, or vice versa.
- Search and filters combine in the AniList API request. Year uses start-date bounds so it also works for manga instead of relying on anime-only seasonal metadata.
- Movies use one TMDB discovery/search request per result page, rather than resolving IMDb IDs separately for every card.
- TMDB supports year filtering for search; genre and release-schedule filtering on search results is applied **per page**, explicitly explained in the UI. Discovery applies those filters server-side as well. Next/Previous still let users explore all result pages.
- Reset cancels pending search edits. Back/forward navigation is authoritative. Request errors show retry actions rather than masquerading as empty results.

## Watchlist

- “Plan to Watch” is available on upcoming cards, anime and movie detail pages, and catalog cards. It works without signing in.
- Local titles are stored under `animeastral-watchlist-v1`. IDs are namespaced by catalog; anime ID 1 and movie ID 1 cannot overwrite each other.
- `/watchlist` combines local anime/movie saves and signed-in AniList anime plans. Existing AniList plans remain managed through Profile; they are not silently overwritten by browser saves.
- Local saves can be marked Planning, Watching, or Completed, and removed. Released planned titles are highlighted.
- Release metadata is checked only for the visible page (12 titles), uses a lightweight AniList query, and can be refreshed with “Check releases again”.
- Local saves are device/browser-specific, not a cloud account or background notification system. Storage permission/quota failures are shown to users, and changes synchronize between tabs.

## Playback and availability

- Release states distinguish Coming soon, Officially released, Release unconfirmed, and Cancelled. Playback failures separately say Stream unavailable; a scheduled release does not guarantee a stream.
- Existing unreleased-title guards remain active, including direct anime watch URLs and movie detail URLs.
- The native anime player stores playback position per anime **and episode**, language, quality, subtitle preference, auto-next, volume, and mute state in this browser.
- Resume skips the last 15 seconds of completed episodes. Progress is saved periodically, on pause, on page hide, and during source cleanup. Storage records are validated and bounded.
- Subtitle preference selects the requested language when available, then falls back. “Off” disables selectable tracks; it cannot remove subtitles burned into the video.
- Server 1 retry clears cached lookup failures before re-enabling requests, preventing immediate re-failover. Existing automatic fallback remains in place.
- Third-party iframe players control their own playback position, quality, and subtitles. The site cannot inspect their cross-origin video state. Embed load timeouts, retries, and a user-operated “Playback not working?” action are provided, without treating iframe load as proof that its video works.

## Performance and accessibility

- Page modules load on demand behind Suspense and a recoverable page error boundary. HLS remains dynamically loaded only when playback needs it.
- The production build emits independent route chunks. Its remaining large-chunk warning is the on-demand HLS dependency, not an eagerly loaded page bundle.
- Skip-to-content link, visible focus styles, form labels, selected-state announcements, named icon buttons, keyboard-activated search suggestions, and focus-managed character dialogs improve navigation.
- Character dialogs trap focus, close with Escape, and return focus to their trigger. Character API errors expose a retry instead of an endless spinner.
- Reduced-motion users skip decorative splash/page transitions and automatic hero rotation. The hero also has an explicit Pause/Resume control.

## Verification

```sh
npm ci
npm run check
```

`check` runs the full Node test suite (including JSDOM interaction tests), TypeScript, and the production build. Tests use mocked catalog/playback responses; they do not certify the uptime or content availability of external services.
