# Discovery, watchlist, and playback improvements

## Catalogs and rankings

- **Anime Movies** means AniList anime films, on both Home and Rankings. Those sections link to anime-film browsing (`/anime?format=MOVIE`).
- **Movies & TV** in navigation is the TMDB catalog of movies *and* TV series. Detail pages are `/movies/:id` and `/tv/:id`; a search for a series title returns the series, not only the movie of the same name.
- Home shows a **Latest Releases** row: AniList airing schedules from the past seven days, newest first, one card per anime, linking to the episode.
- The real application entry point is `src/main.tsx` → `src/App.tsx`. The root `App.tsx` re-exports that implementation to prevent divergent route tables.
- Rankings calculate the year and winter/spring/summer/fall season from the current UTC date instead of a hardcoded season. Category, sort, and timeframe selections are shareable URLs.

## Browsing and search

- Anime and Wiki URLs preserve search, genre/tag, year, season, release status, format, minimum rating, episode-count range, sort order, and page. Wiki additionally preserves anime/manga type.
- Wiki loads continuously: the next page is fetched as the end of the grid scrolls into view (or with **Load more titles**), duplicating nothing between pages, until AniList reports no further pages and the grid says “End of results · N titles”. A failed next page shows a retry instead of an endless spinner.
- Browse lists AniList genres plus popular tags (Isekai, Mecha, Villainess, …); tag categories are sent as `tag`, everything else as `genre`. Season and episode-count filters apply to anime only.
- Genre and tag chips on an anime or manga detail page open Browse with that filter applied (`/anime?genre=…`, `/anime?tag=…`).
- Movies & TV have the matching controls: format (movies/TV shows), genre, release year, minimum rating, release schedule, and sort order. TV-only genres (Kids, News, Reality, Soap, Talk) simply leave movies out of that listing.
- Invalid values are ignored. Manga-only formats are not sent as anime formats, or vice versa.
- The Hentai (18+) anime genre is available as an explicit filter. Adult results are blurred on browse cards and direct detail/watch pages until the visitor signs in with AniList and confirms they are 18 or older. The confirmation is a self-declaration, not verified age assurance; client-side blur is not access control.
- Search and filters combine in the AniList API request. Year uses start-date bounds so it also works for manga instead of relying on anime-only seasonal metadata.
- Movies & TV use one TMDB discovery request per type per result page, or one `/search/multi` request when a query is typed, rather than resolving IMDb IDs separately for every card.
- TMDB supports year filtering for search; genre and release-schedule filtering on search results is applied **per page**, explicitly explained in the UI. Discovery applies those filters server-side as well. Next/Previous still let users explore all result pages.
- Reset cancels pending search edits. Back/forward navigation is authoritative. Request errors show retry actions rather than masquerading as empty results.

## Watchlist

- “Plan to Watch” is available on upcoming cards, anime and movie detail pages, and catalog cards. It works without signing in.
- Local titles are stored under `animeastral-watchlist-v1`. IDs are namespaced by catalog; anime ID 1 and movie ID 1 cannot overwrite each other.
- When signed in, using “Plan to Watch” on an anime also adds it to AniList with PLANNING status so it appears in Profile > My List. If AniList is unavailable, the browser save remains and can be synced again from the title card.
- `/watchlist` combines local anime/movie/TV saves and signed-in AniList anime plans. Existing AniList entries in other statuses are not changed by a browser save.
- Local saves can be marked Planning, Watching, or Completed, and removed. Released planned titles are highlighted.
- Release metadata is checked only for the visible page (12 titles), uses a lightweight AniList query, and can be refreshed with “Check releases again”.
- Local saves are device/browser-specific, not a cloud account or background notification system. Storage permission/quota failures are shown to users, and changes synchronize between tabs.

## Playback and availability

- Release states distinguish Coming soon, Officially released, Release unconfirmed, and Cancelled. Playback failures separately say Stream unavailable; a scheduled release does not guarantee a stream.
- Existing unreleased-title guards remain active, including direct anime watch URLs and movie detail URLs.
- TV episodes unlock only once their own air date has passed. The series player embeds `/embed/tv/{imdbId}/{season}/{episode}`.
- The native anime player stores playback position per anime **and episode**, language, quality, subtitle preference, auto-next, volume, and mute state in this browser.
- Resume skips the last 15 seconds of completed episodes. Progress is saved periodically, on pause, on page hide, and during source cleanup. Storage records are validated and bounded.
- Subtitle preference selects the requested language when available, then falls back. “Off” disables selectable tracks; it cannot remove subtitles burned into the video.
- Server 1 retry clears cached lookup failures before re-enabling requests, preventing immediate re-failover. Existing automatic fallback remains in place.
- Third-party iframe players control their own playback position, quality, and subtitles. The site cannot inspect their cross-origin video state. Embed load timeouts, retries, and a user-operated “Playback not working?” action are provided, without treating iframe load as proof that its video works.
- Third-party players run under our own player shell (`ShieldedEmbed`). A transparent **ad shield** sits over the frame and owns every click, so an ad overlay never receives the user gesture it needs to open a page or a popup; “Unlock controls” frees the player controls for 20 seconds and the shield re-arms automatically. The preference is saved per browser. The frame is deliberately **not** sandboxed: sources such as megaplay detect `sandbox` and refuse to play (“Sandboxed our player is not allowed”), so the click shield — not the attribute — provides the protection.
- Server 1 remains our own native HLS player (resume, subtitles, quality, skip intro, auto next). The shield is only for sources that have to be embedded; the watch page offers “Use Server 1 (our own player)” from inside the shield.

## Performance and accessibility

- HTML is served `no-cache, must-revalidate` (never `no-store`): the document is always revalidated, but Chrome can still keep the page in its back/forward cache, so pressing Back after a long pause is instant instead of a fresh network load over a connection that may have gone quiet. Netlify-style hosts also get the `/*  /index.html  200` fallback in `public/_redirects`, so deep links can never land on a host "page not found".
- Each deploy writes `/version.json` with a build id, and the running app compares it when the tab becomes visible again, on focus, when the connection returns, and every three minutes. A tab left open across a deploy shows "A newer version of Animeastral is ready · Refresh" instead of discovering the mismatch later on a broken page.
- Page modules load on demand behind Suspense and a recoverable page error boundary.
- Route chunks are retried before failing, and a missing chunk (the JS file a previous version of the HTML points at, deleted by a new deploy) reloads the page once with a cache-busting marker so fresh HTML and current asset names are fetched. Automatic recovery is allowed once per 30-second window, so a tab that outlives several deploys can still heal itself, while a permanently broken deploy cannot loop. "Reload app" on the error page forces a cache-busting reload.
- The error page names the actual failure under "Technical details" with a Copy details action, instead of presenting every render error as a connection problem. HLS remains dynamically loaded only when playback needs it.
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
