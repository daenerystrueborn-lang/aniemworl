# Streaming source research — EverythingMoe anime section

Date: 2026-12-16 · EverythingMoe lists **109** anime streaming sites
(`https://everythingmoe.com/section/anime`). This is the shortlist that is
actually usable as a **server** behind Animeastral, ranked by how little work it
needs.

How each one was checked: pages/endpoints were fetched live from this
environment (GET only, no browser JS, no POST). Anything marked **verified**
returned real data here. Anything marked **reachable** loaded but its API needs
one probe from the Railway backend, because it needs POST, signed headers or a
non-blocked IP.

---

## Tier A — ready to integrate now

### 1. Megaplay (the provider we already embed as Server 2) — **verified**

Publishes real API docs at `https://megaplay.buzz/api`.

| Purpose | Endpoint |
| --- | --- |
| AniList id + episode | `https://megaplay.buzz/stream/ani/{anilistId}/{ep}/{sub\|dub}` |
| MAL id + episode | `https://megaplay.buzz/stream/mal/{malId}/{ep}/{sub\|dub}` |
| Catalog episode id | `https://megaplay.buzz/stream/s-2/{episode_embed_id}/{sub\|dub}` |

- Library = the old **HiAnime** catalogue, kept updated; legacy HiAnime episode
  ids still resolve.
- The AniList URL is the one our player already uses, so Server 2 is already
  correct. `/stream/ani/14719/1/sub` loaded the real player page here
  ("File 142279").
- **Player events over `postMessage`** (`data.channel === "megacloud"`,
  `event: time | complete | error`, `type: "watching-log"`) — this is free
  auto-next, progress saving and watch-time logging without touching their DOM.
- Not every show is mapped to AniList/MAL yet (`/stream/s-2/…` always works if
  you have the episode id).
- Caveat seen here: from a datacenter IP the player returned *“Playback failed…
  your ISP may be blocking our servers (Error Code: 232011)”*. Keep the embed
  **client-side** (as it is today) instead of proxying the player page.

### 2. Anikoto catalogue API (`anikotoapi.site`) — **verified, returns clean JSON**

| Purpose | Endpoint |
| --- | --- |
| Newest titles (paged) | `GET https://anikotoapi.site/recent-anime?page=1&per_page=20` |
| One series + every episode | `GET https://anikotoapi.site/series/{id}` |

Verified sample shape (`/recent-anime`):

```json
{ "ok": true,
  "anikoto_domains": ["anikototv.to", "anikoto.cz"],
  "data": [{ "id": 10606, "title": "Mrs. Pepperpot", "mal_id": "2612",
             "episodes": "130", "poster": "https://cdn.anipixcdn.co/…",
             "score": "6.90", "year": 1983,
             "terms_by_type": { "genre": ["Adventure"], "studios": ["Studio Pierrot"] } }],
  "pagination": { "page": 1, "per_page": 20, "total": 10940, "total_pages": 5470 } }
```

Verified sample shape (`/series/{id}`) — this is the useful one:

```json
{ "ok": true, "data": {
    "anime": { "id": 10606, "title": "Mrs. Pepperpot", "mal_id": "2612" },
    "episodes": [{ "number": 1, "episode_embed_id": "591782",
                   "embed_url": { "sub": "https://megaplay.buzz/stream/s-2/591782/sub",
                                  "dub": "https://megaplay.buzz/stream/s-2/591782/dub" } }] } }
```

- Gives us **per-episode sub *and* dub links** plus an authoritative episode
  list — exactly the piece Server 2 is missing today.
- **No search endpoint** (paging only). Match by `mal_id`/title against the
  catalogue, or skip it and keep using the AniList → `/stream/ani/…` shortcut.
- Limits: **60 requests / 120 s per IP**, `429` then `403` on abuse, and the
  docs explicitly say *call it from a server and cache it* — never from the
  browser. So this belongs in the `app-decompiling` backend with a cache table,
  not in the frontend.

---

## Tier B — reachable, API needs one probe from the backend

### 3. AllManga (`allmanga.to`) — **reachable, server-rendered**

- Huge library, server-rendered HTML (no JS needed to list titles/episodes),
  images behind `wp.youtube-anime.com`.
- Known API host: `https://api.allmanga.to/api/…` with `?variables=…` query
  parameters and an **`Origin`/`x-build-id` header requirement**; needs POST and
  a matching build id, so it must be called from the backend.
- Worth it: it is one of the few sources with its **own encode/CDN**, so it does
  not die when megaplay does.

### 4. AniZone (`anizone.to`) — **reachable, own CDN**

- Server-rendered episode pages: `/anime/{slug}/{episode}` (e.g.
  `anizone.to/anime/jnwmayks/12`), 12/12 episodes listed with dates.
- Video is served from their own CDN (`suzaku.xin-cdn.xyz`), which suggests
  **direct m3u8** rather than an iframe — the ideal shape for our native player.
- `/api/…` guesses returned nothing; one probe in DevTools (Network tab on an
  episode page) will show the real path in seconds.

### 5. Gotaku (`gotaku.to`) — **reachable, own encodes**

- `#4` on EverythingMoe, fast, "own encode and server", library tracks AniList
  covers directly (posters are `s4.anilist.co/…`), URLs are
  `/title/{slug}?ep=11&track=sub`.
- Streams run through `gotakuplay.nl`, i.e. also **their own player**, and the
  comments mention a dedicated download button — so a real file/HLS endpoint
  exists.
- `/api/…` returned 404 at the paths tried, so its JSON API has to be read off
  the Network tab.

---

## Tier C — could not be checked from here (blocked, not dead)

| Site | Domain | Why |
| --- | --- | --- |
| MKissa / AllAnime | `allanime.day`, `api.allanime.day` | Cloudflare/WAF rejected the request; endpoint family is `apivtwo/…` (GET) |
| Anify | `api.anify.to` | host did not answer (was a public REST API: `/api/info/{id}`, `/api/search/advanced`) |
| ani.pm | `anipm.pk` | pure SPA, "Loading…" only — API path unknown without JS |
| Miruro | `miruro.cx` | SPA; user reviews say it is *"hitting `megaplay.buzz/api`"* anyway, i.e. same upstream as #1 |
| Re:Anime | `reanime.cz` | SPA; reviewers call it the same family as AniKoto/ani.pm |
| AniKoto site itself | `anikototv.bz` | same-origin HiAnime-style ajax: `ajax/anime/search?keyword=`, `ajax/episode/list/{id}`, `ajax/server/list?servers=`, `ajax/server?get={encrypted}` — HTML responses with encrypted ids, so the documented `anikotoapi.site` wrapper (#2) is strictly better |

---

## What this means for Animeastral

1. **Server 2 is already the best free source there is** — megaplay. What it is
   missing is not a player, it is the **episode list + dub availability**, which
   `anikotoapi.site/series/{id}` provides.
2. **Do not proxy the player page.** Datacenter IPs get `232011` from megaplay.
   Embed it in the browser (current setup) and let the user's own IP stream.
3. **The catalogue APIs go in the backend**, cached: `recent-anime` is 5,470
   pages at 20/page — page it once into a table (`id, title, mal_id, poster,
   year, episodes`) and refresh the newest pages on a schedule.
4. **Next source to add:** AllManga or AniZone (own CDN = survives megaplay
   outages). Both need one Network-tab probe to finalise the path.
5. **Free win:** wire megaplay's `postMessage` events into the player for
   auto-next and real progress saving, since Server 2 currently cannot report
   playback state.

### Suggested server order in the player

| Server | Provider | Player type | Needs |
| --- | --- | --- | --- |
| 1 | MiruDL (our backend) | native HLS | existing |
| 1 alt | AniFam (our backend) | native/iframe | existing |
| 2 | Megaplay `/stream/ani/…` | iframe + shield | existing |
| 3 | Megaplay `/stream/s-2/…` | iframe + shield | Anikoto `/series/{id}` for ids |
| 4 | AllManga / AniZone | native HLS (if m3u8) | one probe + backend route |

Domain churn is the norm for all of these (each site lists 3–12 mirrors), so any
backend integration must treat the domain as configuration, not a constant.
