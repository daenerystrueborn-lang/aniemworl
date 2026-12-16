# Streaming source research — EverythingMoe anime section (v2)

Date: 2026-12-16 · `everythingmoe.com/section/anime` lists **109** anime streaming
sites. This is the expanded shortlist of sources whose **API is actually
reachable**, grouped by how much work each needs.

Two rules of evidence used below:

- **Verified** = I called the endpoint from here and got real data back.
- **Contract extracted** = the endpoint set was read out of working, maintained
  scraper code (cloned from GitHub), so the paths/shapes are exact even though
  the host blocks this sandbox's IP.

The sandbox has no browser, so anything needing POST or a JS bundle is resolved
through the scraper sources rather than guesswork.

---

## 1. The single most important finding

Three independent, actively maintained aggregators (Anivexa-API, whoapi, Kuhi)
all expose **the same response shape**. That shape is the thing to standardise
on in our backend, because every provider below can feed it:

```ts
type StreamServer = {
  name: string;        // "AniZone Sub"
  type: "sub" | "dub";
  quality: string;     // "1080p"
  url: string;         // direct .m3u8 / .mp4, or "" when embed-only
  embed: string;       // iframe page when the stream self-decrypts
  referer: string;     // REQUIRED by several CDNs — must be sent when fetching
  subtitles: { lang: string; url: string }[];
};
type ResolveResult = { servers: StreamServer[]; intro: {start,end} | null; outro: {start,end} | null };
```

Every provider is keyed by **AniList ID** (or title, for the ones with no ID
map) — which is what our app already has. `api.ani.zip` is used inside those
scrapers purely for AniList → site-ID mapping and is worth adopting too.

---

## 2. Verified live (usable today)

### 2.1 Megaplay — iframe, AniList/MAL keyed ✅ active

Docs: `https://megaplay.buzz/api`

| Purpose | URL |
| --- | --- |
| AniList + episode | `https://megaplay.buzz/stream/ani/{anilistId}/{ep}/{sub\|dub}` |
| MAL + episode | `https://megaplay.buzz/stream/mal/{malId}/{ep}/{sub\|dub}` |
| Catalog episode id | `https://megaplay.buzz/stream/s-2/{episode_embed_id}/{sub\|dub}` |

- Already our Server 2. `postMessage` events (`time`, `complete`, `error`,
  `watching-log`) are available for auto-next + progress saving.
- Keep it client-side: from a datacenter IP it answers *“Playback failed…
  your ISP may be blocking our servers (232011)”*.

### 2.2 Anikoto API — JSON catalog + episode list ✅ verified

| Purpose | URL |
| --- | --- |
| Paged catalogue (10,940 titles) | `GET https://anikotoapi.site/recent-anime?page=1&per_page=20` |
| Series + every episode | `GET https://anikotoapi.site/series/{id}` |

`/series/{id}` returns per-episode `episode_embed_id` **and both audio tracks**:

```json
{"ok":true,"data":{"anime":{"id":10606,"mal_id":"2612"},
 "episodes":[{"number":1,"episode_embed_id":"591782",
  "embed_url":{"sub":"https://megaplay.buzz/stream/s-2/591782/sub",
               "dub":"https://megaplay.buzz/stream/s-2/591782/dub"}}]}}
```

No search endpoint; **60 req / IP / 120 s**; docs say server-side only → cache it.

### 2.3 AnimeParadise — clean JSON + own HLS proxy ✅ verified

`api.animeparadise.moe` answers plain GETs with **no auth** (tested from here):

```json
GET https://api.animeparadise.moe/search?q=naruto&v=1
{"success":true,"error":null,"data":[{"_id":"6ICnxe6m3XcIBf5E",
  "title":"Boruto: Naruto Next Generations","link":"boruto-naruto-next-generations",
  "episodes":293,"rate":"62.82","animeSeason":{"season":"Spring","year":2017},
  "posterImage":{"large":"https://s4.anilist.co/…"}}]}

GET https://api.animeparadise.moe/anime/6ICnxe6m3XcIBf5E/episode?v=1
{"success":true,"data":[{"_id":"66a25036c38c9b9594008b18","number":"1",
  "title":"Boruto Uzumaki!","uid":"eba80124-4c48-4bb7-bbc1-ef1884ae9794",
  "origin":"6ICnxe6m3XcIBf5E","image":"https://image.tmdb.org/…","views":55}]}
```

Playback (the only awkward part): a **Next.js server action** POST

```
POST https://www.animeparadise.moe/watch/{uid}?origin={seriesId}
body: [uid, origin]        headers: Accept: text/x-component
                           Next-Action: 60edb8d72ddf7f3fdfbfc1303642e4829b0825ddef
→ response contains "streamLink":"…"
→ play https://stream.animeparadise.moe/m3u8?url=<that link>    (their HLS proxy, no CORS fight)
```

Sub-only, no soft subs, and the `Next-Action` id is build-specific → pin it in
config and expect to refresh it occasionally.

---

## 3. Contract extracted — these give a **raw m3u8** (best fit for our player)

This is the important group: a direct HLS URL means **no iframe, no ads, no
click shield, no sandbox problems** — it runs in our existing native
`MiruPlayer` + hls.js stack.

### 3.1 AniZone (`anizone.to`) — direct m3u8 from a page blob

```
search  : GET https://anizone.to/anime?search=<title with + for spaces>
          HTML contains  JSON.parse('[{"slug":"jnwmayks","main_title":"Fool Night",
                            "episode_count":12,"start_year":2026,"type":"Web"}]')

episode : GET https://anizone.to/anime/{slug}/{n}
          HTML contains  vidstackPlayer(JSON.parse('{"src":"https:\/\/…\/master.m3u8", … }'))
          → unescape \/ → that is the playable master playlist
          → also surfaces a chapters.vtt track
```

- Self-hosted catalogue, server-rendered, **no auth, no JS needed** — the only
  hard part is the JSON-inside-JS-string decoding (two `JSON.parse`s).
- Sub only; no subtitle tracks (chapters.vtt is intro-skip markers, not subs).

### 3.2 Gotaku (`gotaku.to`) — direct m3u8, AniList IDs in the page

```
title   : GET https://gotaku.to/title/{slug}?ep={n}
          HTML contains  "anilist_id":<number>   → perfect AniList mapping
                         src="/embed/{embedId}"

embed   : GET https://gotaku.to/embed/{embedId}
          HTML contains  <source src="https://…/….m3u8" type="application/x-mpegurl">
          → send Referer: https://gotaku.to/ when pulling the manifest
```

- Own encodes, has **both SUB and DUB** rows in its listings.
- Behind Cloudflare → needs FlareSolverr or a real-browser UA for the HTML GETs.
- Slugs are short opaque ids (`a0izj6`), so the catalogue has to be crawled once
  and indexed by `anilist_id` (that is what the working scraper does).

### 3.3 Anime Nexus (`api.anime.nexus`) — cleanest JSON of the lot

```
GET https://api.anime.nexus/anime/{featured|popular|latest|recent|seasonal}
    → {"data":[{"id":…,"slug":…,"name":…,"name_alt":…}]}
GET https://api.anime.nexus/series/{id}   → {"data":[{"id":…,"number":1,…}]}
GET https://api.anime.nexus/stream/{episodeId} → {"data":{…playable…}}
```

No auth, plain JSON, tiny payloads. Blocked from this IP (so: **unverified but
contract is exact**), and it is IP-sensitive by reputation — test from Railway
before committing to it.

---

## 4. Reachable but weaker / more work

| Site | Endpoint base | Notes |
| --- | --- | --- |
| **AnimeOnsen** | `https://api.animeonsen.xyz/v4/search` (public); rest of `/v4/*` is 401 | Returns **DASH `.mpd`, not m3u8** → needs dash.js. Requires modern Chrome UA + `Referer`. **No subtitles at all.** IP-sensitive. |
| **AniHQ** | `https://anihq.cc` | HTML scraping, Cloudflare |
| **AnimeGG** | `https://www.animegg.org` | HTML scraping, mp4 |
| **KickAssAnime** | `https://kaa.lt` → streams on `https://hls.krussdomi.com` | HLS, but heavy anti-bot |
| **Mmani** | `https://mmani.com`, player `https://play.anien.top` | embed player |
| **ani.pm** | embed host `https://embed.settlar.io` | SPA; embeds are the only stable surface |
| **Re:Anime** | `https://reanime.to` → `https://flixcloud.cc` | self-decrypting iframe (needs browser) |
| **Aniwaves** | `https://aniwaves.ru` → `https://play.echovideo.ru` | embed player |
| **Senshi** | `https://senshi.to` → `https://chad.anidap.lol` | embed player |
| **AnimeHeaven** | `https://animeheaven.me` | direct mp4 but obfuscated slugs (`anime.php?0pqfl`), no JSON |
| **Animetsu** | `animetsu.site`, **keyed by AniList ID** (`/anime/212888`) | had a public backend (`/api/anime/:id/watch/:ep?server=auto`); wrappers now marked *upstream dead* — check before relying |
| **AniKoto site ajax** | `anikototv.bz/ajax/{anime/search, episode/list, server/list, server?get=}` | HTML + encrypted link ids; the documented `anikotoapi.site` (2.2) is strictly better |

---

## 5. Recommendation

**Add two native-HLS servers before adding any more iframes**, because they
remove a whole class of bugs (ads, top-navigation, sandbox, black video):

1. **AniZone** — self-hosted m3u8, no auth, server-rendered HTML only. Needs one
   backend route (`/anizone/search`, `/anizone/stream`) + two regex decodes.
2. **Gotaku** — m3u8 + dub support; needs a Cloudflare pass (FlareSolverr or a
   residential proxy) and a one-time catalogue crawl for `anilist_id` slugs.

Then, for breadth with almost no work:

3. **AnimeParadise** — three JSON calls, no auth; sub-only, Next-Action POST for
   the final link, HLS proxy already exists (`stream.animeparadise.moe/m3u8?url=`).
4. **Anime Nexus** — cleanest JSON; verify reachability from the Railway box first.
5. **Anikoto API** — keep as the episode-list/dub oracle for Megaplay embeds.

All of these are free and none require an API key. Every one of them can be
normalised into the `{ servers[], intro, outro }` shape in §1, so the player only
ever needs to understand one contract.

### Compatibility with what we already have

| Server | Source | Player | Work |
| --- | --- | --- | --- |
| 1 | MiruDL | native HLS | existing |
| 1 alt | AniFam | native/iframe | existing |
| 2 | Megaplay `/stream/ani/…` | iframe + shield | existing |
| **3** | **AniZone** | **native HLS** | new backend route |
| **4** | **Gotaku** | **native HLS** | backend + CF solver |
| **5** | **AnimeParadise** | **native HLS** via their proxy | backend route |
| 6 | Anime Nexus | native HLS | backend route (test IP first) |
| 7 | Anikoto API | feeds Server 2 | backend cache |

Domain churn is normal for all of these (each site lists several mirrors), so
treat every hostname as configuration, not a constant, and keep one fallback
domain per provider in `.env`.

---

## 6. Implemented: Server 3 with four sources

The research is now wired up. One endpoint resolves a title + episode into a
playable stream, trying four sources and returning whichever answers first.

| Source | How the stream is exposed | Referer needed | Audio |
| --- | --- | --- | --- |
| **AniZone** | `vidstackPlayer(JSON.parse('…'))` blob on `/anime/{slug}/{ep}` → `master.m3u8` | no | sub |
| **AnimeParadise** | JSON API for search/episodes → Next.js action returns `streamLink` → their `/m3u8?url=` proxy | no | sub |
| **Gotaku** | `/browse?q=` search → `/title/{slug}?ep=n` → `/embed/{id}` → `<source src=…m3u8>` | **yes** | sub + dub |
| **Anime Nexus** | JSON API `/anime/{feed}` → `/series/{id}` → `/stream/{id}` → `data.hls` + subtitle tracks | **yes** | sub/dub flagged |

| Piece | File |
| --- | --- |
| Resolver (Vercel function + dev middleware) | `api/stream.js` |
| Manifest proxy for referer-locked CDNs | `api/hls.js` |
| Browser client | `src/lib/anizone.ts` |
| Player (native HLS, source picker) | `src/components/AniZonePlayer.tsx` |
| Server picker entry | `src/pages/watch.tsx` → `Server 3` |
| CLI verification | `scripts/probe-stream.mjs` |
| Tests (20) | `tests/server3.test.mjs` |

### Contract

```
GET /api/stream?titles=<a|b|c>&ep=<n>&track=sub|dub&anilist=<id>&provider=auto|anizone|gotaku|nexus|paradise

200 { ok: true, provider: "gotaku", label: "Gotaku",
      url: "https://<us>/api/hls?u=…&r=…" | "https://cdn…/master.m3u8",
      direct: "https://cdn…/master.m3u8", proxied: true,
      chapters: null, subtitles: [], dubbed: false,
      title: "ONE PIECE", slug: "gsrswx", episode: 1, track: "sub", tried: [] }

502 { ok: false, error: "No source returned a stream for this episode",
      tried: [ { provider: "anizone",  reason: "challenge" },
               { provider: "paradise", reason: "no-match" },
               { provider: "gotaku",   reason: "anilist-mismatch" },
               { provider: "nexus",    reason: "catalog-unreachable" } ] }
```

`reason` values: `search-fetch failed`, `challenge` (Cloudflare), `no-match`,
`no-stream`, `no-episode`, `anilist-mismatch`, `catalog-unreachable`,
`action-http-4xx`. That is what makes a dead source obvious instead of looking
like a broken player.

### Why there is a second endpoint

Gotaku and Anime Nexus lock their CDNs to a `Referer` header that a browser is
not allowed to set. `/api/hls` fetches those manifests with the header, then
rewrites every URI inside (`#EXT-X-KEY`, `#EXT-X-MAP`, `#EXT-X-MEDIA`, variant
playlists and segments) back through itself. **Only manifests are proxied** —
segments are rewritten to their direct CDN URLs, so no video bytes pass through
a serverless function.

It is not an open proxy: `u` must be https, its host must match the allowlist for
that referer (`gotaku.to`, `gotakuplay.nl`, `anime.nexus`, `anizone.to`,
`xin-cdn.xyz`, `animeparadise.moe`, extendable with `HLS_ALLOW_HOSTS`), and IP
literals are rejected.

### Behaviour in the app

- **Server 3** has a Source dropdown: Auto (try all), AniZone, Gotaku, Anime
  Nexus, AnimeParadise — so any one source can be tested on its own.
- The current Sub/Dub choice is passed through; Gotaku and Nexus carry dubs.
- Anything unexpected — no match, upstream blocked, manifest stalls for 25 s —
  shows the reason and switches to **Server 2**, which always has an embed.
- Gotaku pages state their AniList id, so a free-text search that lands on the
  wrong season is rejected (`anilist-mismatch`) instead of playing the wrong show.

### How to verify against the live sites

This sandbox has no route to those hosts, so use a machine that does:

```
node scripts/probe-stream.mjs "Fool Night" 1
node scripts/probe-stream.mjs "One Piece" 1 gotaku
npm run dev      # open the app, pick Server 3, choose a Source
```

Known limits: Anime Nexus only exposes recent/popular feeds, so older titles
report `no-match`; AniZone is sub-only; Gotaku may need a Cloudflare pass from a
datacenter IP, in which case the probe says `challenge`.

---

## 7. Server 1 is now VidSrc

The scraper chain turned out to be the wrong thing to lead with: it depends on
four sites' markup and on our own function being allowed to reach them. VidSrc
is a hosted player keyed by a **TMDB id**, so playback depends on nothing we
scrape.

```
movie : https://vidsrc.tw/embed/movie/{tmdbId}
tv    : https://vidsrc.tw/embed/tv/{tmdbId}/{season}/{episode}?autonext=1
picker: https://vidsrc.tw/embed/tv/{tmdbId}?autonext=1
```

- Docs: `https://vidsrc.tw/vidsrc/docs/` — no key, no sign-up; every mirror
  (`vidsrc.tw`, `vidsrc.sh`, `vidsrc.icu`) serves the same content, and the
  player posts `PLAYER_EVENT` messages for progress/auto-next.
- It is an **iframe**, so it sits behind our existing click shield like
  MegaPlay does.

### The only real work: AniList → TMDB

`src/lib/vidsrc.ts` searches TMDB with the key the site already uses
(`/search/tv`, `/search/movie`), scores candidates against every title AniList
gave us, and rejects anything below a 60% match. Then:

- **Movies** (`format === "MOVIE"` or a single episode) → `/embed/movie/{id}`.
- **Series** → season from the title (`Season 2`, `2nd Season`, `Part 3`, `S21`).
  If the title carries no season and TMDB lists several, we deliberately use
  VidSrc's own picker rather than guess — a wrong guess plays the wrong episode.
- Lookup failure (no TMDB match, TMDB unreachable) falls through to Server 4
  instead of leaving a dead frame.

### Server numbering

| # | Internal key | What it is | Why it sits here |
| --- | --- | --- | --- |
| 1 | `vidsrc` | hosted player (**VidBox** default source) | plays without any scraping; anime needs only the AniList id |
| 2 | `original` | hosted embed fallback (MegaPlay) | same class of player, different library |
| 3 | `mirudl` | our backend, native HLS | best quality control, but a backend we have to keep alive |
| 4 | `anifam` | backend fallback | second backend |
| 5 | `anizone` | the scraper chain from §6 | breadth, and it streams direct HLS |

**Naming policy (2026-12).** The picker shows numbers only — `Server 1…5`,
`Source 1…3`, `Mirror 1…3`. Provider names never reach the DOM: the select
*values* are numbers too, and the internal keys above live behind
`src/lib/servers.ts`. A test walks the rendered watch page and fails if any of
VidSrc/VidBox/VidPlus/MiruDL/MegaPlay/AniZone/AniFam/Gotaku/Nexus appears in it.
This replaced the old "Server 3 · Alternate" compromise, which still leaked one
name.

Server 1's source order is chosen for reliability, not equality: source 1 is the
AniList-keyed episode page (no lookup, verified to answer), source 2 is the
TMDB-keyed embed for movies and TV, source 3 is the AniList-keyed bare player
(unconfirmed host, kept as an alternate).

### Tests

`tests/vidsrc.test.mjs` (8) covers season parsing, the ambiguity rule, embed URL
shapes for both hosts, TMDB scoring, and every failure message. Server-agnostic UI
tests were updated for the new default: the picker is driven through a `pickServer`
helper, and a partial detail response (no titles) now switches Server 1 to VidPlus
instead of handing off to Server 4.

## 8. VidBox / VidPlus

VidBox (`vidbox.ac`) and VidPlus (`player.vidplus.to`) are the same project — the
site is the browse front end, the player is the embed. Corrected after probing a
real episode page on 2026-12-16.

**Correction.** An earlier pass recorded "VidBox has no anime route". That was
wrong, and the mistake was mine: I probed `/embed/anime/21/1`, which is not a
VidBox path, and concluded the route was missing. The anime routes exist and are
**keyed by AniList id**, which is the best case for us:

| Route | Shape | What it is |
| --- | --- | --- |
| show page | `https://vidbox.ac/anime/{anilistId}` | title, banner, episode grid, Sub/Dub badges |
| episode page | `https://vidbox.ac/watch/anime/{anilistId}?ep={n}` | the player page we can frame |
| bare player | `https://player.vidplus.to/embed/anime/{anilistId}/{episode}?dub={true\|false}` | same player, no site chrome |

Verified by fetching `https://vidbox.ac/watch/anime/16?ep=7`: renders
"Honey and Clover" episode 7 with a 24-episode grid, and the artwork is served
from `anilistcdn` through `vidbox.ac/api/aimg/...`, so the ids really are AniList
ids (16 = Hachimitsu to Clover). No TMDB lookup anywhere.

What we still cannot see: `player.vidplus.to` refuses every probe, root included,
so the bare-player form is documented-but-unconfirmed. The `/watch/anime/...` page
answers normally, so that is the form we ship.

Also note: `/embed/...` is not a VidBox path at all, and `/tv/{id}/{s}/{e}` is not
its episode form either — TV episodes are `?s=&e=` query state on `/tv/{id}`. Our
earlier "404" readings were probing paths the site never had.

### What Server 1 does with it

| Source | Key | Needs lookup | Scope | Confirmed? |
| --- | --- | --- | --- | --- |
| VidSrc (default) | TMDB id | yes (`findVidSrcTarget`) | movies, TV, anime | yes |
| VidBox | AniList id | **no** | anime only | pages answer; framing unverified |
| VidPlus player | AniList id | **no** | anime only | no — host refuses probes |

The picker (`#embed-source`) shows the AniList sources only for TV entries. When
VidSrc cannot match a title, Server 1 switches to **VidBox** rather than dropping
the episode to Server 4, because an AniList id is always in the URL. If a frame
renders blank, switch Source before assuming the server is gone — a cross-origin
refusal is invisible to our page.

Availability is per title: VidBox shows "Waiting for release" when it holds no HD
source for a show, so an empty player can mean "not carried" rather than "broken".

### Tests

`tests/vidsrc.test.mjs` (9) covers season parsing, the ambiguity rule, embed URL
shapes for all three sources, TMDB scoring, and every failure message.
Server-agnostic UI tests drive the picker through a `pickServer` helper; a partial
detail response (no titles) now keeps Server 1 on the VidBox source instead of
handing off to Server 4.

## 9. Why there is no full ad blocker in the page

Asked directly, so recorded: the site already ships the strongest ad protection a
web page can apply to someone else's player, and no browser extension is needed
for it.

**What we do.** `ShieldedEmbed` puts a transparent layer over every third-party
frame that swallows clicks. An ad overlay inside the frame needs a real user
gesture to open a page, a popup or a redirect, and it never gets one. Players that
need a click to start get a 20-second "unlock controls" window, then the shield
re-arms on its own. The frame is also given a narrow permissions policy
(`autoplay; fullscreen; picture-in-picture; encrypted-media`).

**What a page cannot do.** Everything an ad blocker actually blocks happens at the
network layer: it cancels requests to ad hosts, strips scripts and cosmetics on
the page it is filtering. A cross-origin iframe is a separate browsing context —
our JavaScript cannot read its DOM, cancel its requests, or list its resources.
So in-frame pre-rolls, banners inside the player, and third-party beacons are out
of reach no matter how much code we add.

**The two mechanisms that would work, and why we do not use them.**

1. `sandbox` on the iframe (no `allow-popups`, no `allow-top-navigation`). Tried
   and reverted: several players detect the attribute and refuse to play at all,
   which is the black-video failure from earlier rounds. The click shield buys the
   same protection without the breakage.
2. Proxy the player's HTML through our own server and rewrite the ad scripts out.
   That is realistically what an ad blocker's extension does, and it is fragile:
   the players are JS apps that build their own requests, the video CDNs check
   origin and referer, and every upstream change breaks the rewrite. It would also
   put their traffic (and their legal exposure) on our domain.

**The honest alternative.** Our own players stream direct HLS, so they have no ads
by construction: no iframe, no ad network, nothing to shield. When the native path
works for a title it is strictly better than any embed, which is why Server 3 and
Server 5 exist even though the hosted embeds are more reliable overall.
