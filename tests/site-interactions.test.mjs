import test, { after, afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { act } from "react";
import { WATCHLIST_KEY } from "../src/lib/watchlist.ts";
import {
  PLAYER_PREFS_KEY,
  PROGRESS_KEY,
} from "../src/lib/player-preferences.ts";

const dom = new JSDOM(
  '<!doctype html><html><body><div id="root"></div></body></html>',
  { url: "https://site.test/anime" },
);
for (const key of [
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "location",
  "history",
  "Event",
  "MouseEvent",
  "KeyboardEvent",
  "PopStateEvent",
  "HTMLElement",
  "HTMLMediaElement",
  "Node",
  "Element",
  "MutationObserver",
  "DocumentFragment",
  "CustomEvent",
  "NodeFilter",
  "HTMLInputElement",
  "HTMLSelectElement",
  "FocusEvent",
]) {
  Object.defineProperty(globalThis, key, {
    configurable: true,
    writable: true,
    value: dom.window[key],
  });
}
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
globalThis.self = dom.window;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
for (const key of ["addEventListener", "removeEventListener", "dispatchEvent"])
  globalThis[key] = window[key].bind(window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no observers; the home page fades sections in when they scroll into view.
for (const name of ["IntersectionObserver", "ResizeObserver"])
  globalThis[name] = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  };
window.scrollTo = () => {};
window.matchMedia = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
});
HTMLMediaElement.prototype.play = () => Promise.resolve();
HTMLMediaElement.prototype.pause = () => {};
HTMLMediaElement.prototype.load = () => {};
HTMLMediaElement.prototype.canPlayType = () => "probably";
Object.defineProperty(HTMLMediaElement.prototype, "duration", {
  configurable: true,
  get: () => 1400,
});
Object.defineProperty(HTMLMediaElement.prototype, "textTracks", {
  configurable: true,
  get: () =>
    Object.assign([], { addEventListener() {}, removeEventListener() {} }),
});

const directory = await mkdtemp(path.resolve("node_modules/.interactions-"));
const outfile = path.join(directory, "ui.mjs");
await build({
  stdin: {
    contents: `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    import { Router, Route, useLocation } from 'wouter';
    import PageErrorBoundary from './src/components/PageErrorBoundary';
    import { AuthProvider } from './src/lib/auth-context';
    import { useUrlFilters } from './src/hooks/useUrlFilters';
    import SaveTitleButton from './src/components/SaveTitleButton';
    import Watchlist from './src/pages/watchlist';
    import Anime from './src/pages/anime';
    import Movies from './src/pages/movies';
    import MoviePlayback from './src/components/MoviePlayback';
    import MiruPlayer from './src/components/MiruPlayer';
    import WatchPage from './src/pages/watch';
    import ShieldedEmbed from './src/components/ShieldedEmbed';
    import UpdateBanner from './src/components/UpdateBanner';
    import NavBar from './src/components/NavBar';
    import Wiki from './src/pages/wiki-detail';
    import WikiBrowse from './src/pages/wiki';
    import Rankings from './src/pages/rankings';
    import Tv from './src/pages/tv-detail';
    import Home from './src/pages/home';
    import Latest from './src/components/LatestReleases';
    import { RouterInner } from './src/App';
    function BoundaryContent({ location }) {
      if (new URLSearchParams(window.location.search).has('crash')) throw new Error('probe render failure');
      return <p>Recovered route: {location}</p>;
    }
    function BoundaryProbe() {
      const [location] = useLocation();
      return <PageErrorBoundary resetKey={location}><BoundaryContent location={location} /></PageErrorBoundary>;
    }
    function Filters() {
      const { filters, input, setInput, update } = useUrlFilters();
      return <><input aria-label="Filter probe" value={input} onChange={e => setInput(e.target.value)} /><button onClick={() => update({ genre: '' })}>Clear genre</button><output>{JSON.stringify(filters)}</output></>;
    }
    export function mount(name, props = {}, cached = []) {
      const Component = { save: SaveTitleButton, watchlist: Watchlist, anime: Anime, movies: Movies, playback: MoviePlayback, player: MiruPlayer, filters: Filters, nav: NavBar, wiki: Wiki, rankings: Rankings, routes: RouterInner, boundary: BoundaryProbe, watch: WatchPage, tv: Tv, home: Home, latest: Latest, shield: ShieldedEmbed, update: UpdateBanner, wikibrowse: WikiBrowse }[name];
      const route = { wiki: "/wiki/:id", wikibrowse: "/wiki", watch: "/watch/:id", tv: "/tv/:id", movies: "/movies", home: "/" }[name] || "/anime";
      const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: Infinity, refetchOnWindowFocus: false } } });
      for (const [key, data] of cached) client.setQueryData(key, data);
      const root = createRoot(document.getElementById('root'));
      root.render(<QueryClientProvider client={client}><AuthProvider><Router>{name === "routes" || name === "boundary" ? <Component /> : <Route path={route}><Component {...props} /></Route>}</Router></AuthProvider></QueryClientProvider>);
      return { root, client };
    }
  `,
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  jsx: "automatic",
  define: {
    "import.meta.env": JSON.stringify({
      BASE_URL: "/",
      VITE_API_URL: "",
      VITE_BUILD_ID: "build-under-test",
    }),
  },
});
const { mount } = await import(pathToFileURL(outfile).href);
let mounted;
const originalFetch = globalThis.fetch;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState({}, "", "/anime");
  globalThis.fetch = async (raw) => {
    throw new Error(`Unexpected API request: ${raw}`);
  };
});
afterEach(async () => {
  if (mounted) {
    await act(async () => mounted.root.unmount());
    mounted.client.clear();
    mounted = undefined;
  }
  globalThis.fetch = originalFetch;
});
after(async () => {
  dom.window.close();
  await rm(directory, { recursive: true, force: true });
});
async function show(name, props = {}, cached = []) {
  await act(async () => {
    mounted = mount(name, props, cached);
  });
  return mounted;
}
async function flush(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}
// Server 1 is the default now, so tests that exercise another server
// pick it from the picker the same way a visitor would.
const SERVER_KEYS = ["vidsrc", "original", "mirudl", "anifam", "anizone"];
async function pickServer(value) {
  const select = document.querySelector("#watch-source");
  // The select carries numbers, so map the mode back the way a visitor would
  // read it off the picker.
  select.value = String(SERVER_KEYS.indexOf(value) + 1);
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await flush(100);
}

async function click(element) {
  assert.ok(element, "click target exists");
  await act(async () =>
    element.dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
}
async function change(element, value) {
  assert.ok(element, "change target exists");
  await act(async () => {
    const prototype =
      element.tagName === "INPUT"
        ? window.HTMLInputElement.prototype
        : window.HTMLSelectElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(
      element,
      value,
    );
    element.dispatchEvent(
      new Event(element.tagName === "INPUT" ? "input" : "change", {
        bubbles: true,
      }),
    );
  });
}
const saved = {
  id: 1,
  kind: "anime",
  title: "Planned anime",
  cover: "",
  status: "PLANNING",
  savedAt: 1,
};

test("Plan to Watch saves/removes locally and keeps anime/movie IDs separate", async () => {
  await show("save", {
    item: { id: 1, kind: "anime", title: "Planned anime", cover: "" },
  });
  await click(document.querySelector("button"));
  assert.equal(
    JSON.parse(localStorage.getItem(WATCHLIST_KEY))[0].kind,
    "anime",
  );
  assert.match(document.body.textContent, /Saved to Watchlist/);
  const other = { ...saved, kind: "movie", title: "Movie with same ID" };
  await act(async () => {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify([saved, other]));
    window.dispatchEvent(new Event("animeastral-watchlist-change"));
  });
  await click(document.querySelector("button"));
  assert.deepEqual(
    JSON.parse(localStorage.getItem(WATCHLIST_KEY)).map((x) => x.kind),
    ["movie"],
  );
  assert.match(document.body.textContent, /Plan to Watch/);
});

test("Plan to Watch also adds a signed-in anime to the AniList library", async () => {
  localStorage.setItem("animeastral_anilist_token", "test-token");
  let savedVariables;
  globalThis.fetch = async (_raw, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    const query = body?.query || "";
    if (query.includes("Viewer"))
      return Response.json({ data: { Viewer: { id: 707, name: "LibraryTester", statistics: {} } } });
    if (query.includes("MediaListCollection"))
      return Response.json({ data: { anime: { lists: [] }, manga: { lists: [] } } });
    if (query.includes("SaveMediaListEntry")) {
      savedVariables = body.variables;
      return Response.json({ data: { SaveMediaListEntry: { id: 9001, status: "PLANNING", progress: 0 } } });
    }
    throw new Error(`Unexpected AniList request: ${query}`);
  };
  await show("save", {
    item: { id: 42, kind: "anime", title: "Planned anime", cover: "cover.jpg" },
  });
  await flush(80);
  await click(document.querySelector("button"));
  await flush();
  assert.equal(JSON.parse(localStorage.getItem(WATCHLIST_KEY))[0].id, 42);
  assert.deepEqual(savedVariables, { mediaId: 42, status: "PLANNING" });
  assert.match(document.body.textContent, /In AniList Library/);
});

test("storage failures show an actionable message instead of falsely claiming a title was saved", async () => {
  await show("save", {
    item: { id: 1, kind: "movie", title: "Movie", cover: "" },
  });
  const original = window.Storage.prototype.setItem;
  try {
    window.Storage.prototype.setItem = () => {
      throw new Error("Quota");
    };
    await click(document.querySelector("button"));
    assert.match(
      document.querySelector('[role="alert"]').textContent,
      /Could not save your list/,
    );
    assert.equal(
      document.querySelector("button").getAttribute("aria-pressed"),
      "false",
    );
  } finally {
    window.Storage.prototype.setItem = original;
  }
});

test("watchlist combines anime and movies, highlights release, and updates saved status", async () => {
  const movie = { ...saved, kind: "movie", title: "Planned movie" };
  localStorage.setItem(WATCHLIST_KEY, JSON.stringify([saved, movie]));
  await show("watchlist", {}, [
    [["saved-release", "anime", 1], { state: "released", date: "2026" }],
    [["saved-release", "movie", 1], { state: "upcoming", date: "2027" }],
  ]);
  assert.equal(document.querySelectorAll("article").length, 2);
  assert.match(
    document.body.textContent,
    /Your planned title has been released/,
  );
  assert.ok(document.querySelector('a[href="/movies/1"]'));
  await change(
    document.querySelector(
      'select[aria-label="Watchlist status for Planned anime"]',
    ),
    "COMPLETED",
  );
  assert.equal(
    JSON.parse(localStorage.getItem(WATCHLIST_KEY)).find(
      (x) => x.kind === "anime",
    ).status,
    "COMPLETED",
  );
  await click(
    document.querySelector('button[aria-label*="Remove Planned movie"]'),
  );
  assert.equal(document.querySelectorAll("article").length, 1);
});

test("URL filters survive changes and back navigation, including clearing a search", async () => {
  history.replaceState(
    {},
    "",
    "/anime?q=Example&genre=Isekai&year=2027&format=TV",
  );
  await show("filters");
  assert.equal(document.querySelector("input").value, "Example");
  await click(document.querySelector("button"));
  assert.equal(new URLSearchParams(location.search).get("genre"), null);
  assert.equal(new URLSearchParams(location.search).get("year"), "2027");
  await change(document.querySelector("input"), "");
  await flush(400);
  assert.equal(new URLSearchParams(location.search).get("q"), null);
  await act(async () => {
    history.pushState({}, "", "/anime?q=Back&genre=Fantasy");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  assert.equal(document.querySelector("input").value, "Back");
  await flush(400);
  assert.equal(new URLSearchParams(location.search).get("q"), "Back");
  assert.match(document.querySelector("output").textContent, /Fantasy/);
});

test("reported movie embed failure shows Stream unavailable and has a working retry", async () => {
  await show("playback", { imdbId: "tt123", title: "Released movie" }, [
    [
      ["movie-release", "tt123"],
      { status: "Released", releaseDate: "2020-01-01", imdbId: "tt123" },
    ],
  ]);
  assert.ok(document.querySelector("iframe"));
  await click(
    [...document.querySelectorAll("button")].find((button) =>
      /Playback not working/.test(button.textContent),
    ),
  );
  assert.match(document.body.textContent, /Stream unavailable/);
  assert.equal(document.querySelector("iframe"), null);
  await click(
    [...document.querySelectorAll("button")].find((button) =>
      /Retry player/.test(button.textContent),
    ),
  );
  assert.ok(document.querySelector("iframe"));
});

test("native player restores position, saves progress and subtitle/auto-next choices", async () => {
  localStorage.setItem(
    PLAYER_PREFS_KEY,
    JSON.stringify({
      track: "dub",
      subtitle: "off",
      autoNext: false,
      quality: "720p",
      volume: 0.5,
      muted: false,
    }),
  );
  localStorage.setItem(
    PROGRESS_KEY,
    JSON.stringify({
      "10:1": { position: 180, duration: 1400, updatedAt: Date.now() },
    }),
  );
  globalThis.fetch = async (raw) => {
    assert.match(String(raw), /\/api\/mirudl\/play/);
    return Response.json({
      proxyHlsUrl: "/api/proxy/hls?token=test",
      downloadUrl: "/api/download?token=test",
      selectedQuality: "720p",
    });
  };
  let next = 0;
  await show("player", {
    animeId: "10",
    malId: null,
    titles: ["Example"],
    episodeId: "ep1",
    episodeNumber: 1,
    title: "Example",
    onPrev() {},
    onNext() {
      next++;
    },
    hasPrev: false,
    hasNext: true,
    track: "dub",
    onTrackChange() {},
    onFailure(message) {
      throw new Error(message);
    },
    quality: "720p",
    onQualityChange() {},
    onDownload() {},
    downloading: false,
    onCancelDownload() {},
  });
  await flush(80);
  const video = document.querySelector("video");
  assert.equal(document.querySelector("#subtitle-language").value, "off");
  await act(async () => video.dispatchEvent(new Event("loadedmetadata")));
  assert.equal(video.currentTime, 180);
  assert.equal(video.volume, 0.5);
  await act(async () => {
    video.currentTime = 240;
    video.dispatchEvent(new Event("pause"));
  });
  assert.equal(
    JSON.parse(localStorage.getItem(PROGRESS_KEY))["10:1"].position,
    240,
  );
  await act(async () => video.dispatchEvent(new Event("ended")));
  assert.equal(next, 0, "saved auto-next off is respected");
  await change(document.querySelector("#subtitle-language"), "es");
  assert.equal(
    JSON.parse(localStorage.getItem(PLAYER_PREFS_KEY)).subtitle,
    "es",
  );
});

test("rankings use the current year/season and do not offer removed categories", async () => {
  history.replaceState({}, "", "/anime?category=movies&time=This+Season");
  const now = new Date();
  let requested;
  globalThis.fetch = async (_, options) => {
    requested = JSON.parse(options.body).variables;
    return Response.json({ data: { Page: { media: [] } } });
  };
  await show("rankings");
  await flush();
  assert.equal(requested.year, now.getUTCFullYear());
  assert.equal(
    requested.season,
    ["WINTER", "SPRING", "SUMMER", "FALL"][Math.floor(now.getUTCMonth() / 3)],
  );
  assert.equal(requested.format, "MOVIE");
  const buttons = [...document.querySelectorAll("button")].map(
    (button) => button.textContent,
  );
  assert.ok(buttons.includes("Anime Movies"));
  assert.ok(!buttons.includes("Manhwa") && !buttons.includes("Novels"));
});

test("rankings show each anime once under its name, not its season", async () => {
  history.replaceState({}, "", "/anime");
  const entry = (id, title, format, relations = []) => ({
    id,
    format,
    title: { english: title },
    relations: { edges: relations },
  });
  const database = {
    1: entry(1, "Gintama", "TV"),
    2: entry(2, "Gintama Season 3", "TV", [
      {
        relationType: "PREQUEL",
        node: { id: 1, type: "ANIME", title: { english: "Gintama" } },
      },
    ]),
    3: entry(3, "Gintama: THE VERY FINAL", "MOVIE", [
      {
        relationType: "PREQUEL",
        node: { id: 2, type: "ANIME", title: { english: "Gintama Season 3" } },
      },
    ]),
    4: entry(4, "Frieren: Beyond Journey's End", "TV"),
  };
  globalThis.fetch = async (_, options) => {
    const { variables } = JSON.parse(options.body);
    if (variables.ids) {
      return Response.json({
        data: {
          Page: {
            media: variables.ids.map((id) => database[id]).filter(Boolean),
          },
        },
      });
    }
    return Response.json({
      data: { Page: { media: [database[2], database[3], database[4]] } },
    });
  };
  await show("rankings");
  await flush();
  const titles = [...document.querySelectorAll('a[href^="/wiki/"] p')].map(
    (node) => node.textContent,
  );
  assert.deepEqual(titles, ["Gintama", "Frieren: Beyond Journey's End"]);
  assert.doesNotMatch(titles.join(" "), /Season|VERY FINAL/);
});

test("anime browse sends URL filters together and restores them in visible controls", async () => {
  history.replaceState(
    {},
    "",
    "/anime?q=Example&genre=Isekai&year=2027&format=TV&status=NOT_YET_RELEASED" +
      "&rating=80&episodes=standard&sort=SCORE_DESC",
  );
  let variables;
  globalThis.fetch = async (_, options) => {
    variables = JSON.parse(options.body).variables;
    return Response.json({ data: { Page: { media: [] } } });
  };
  await show("anime");
  await flush();
  assert.equal(variables.search, "Example");
  assert.equal(variables.tag, "Isekai");
  assert.equal(variables.status, "NOT_YET_RELEASED");
  assert.equal(variables.minScore, 79);
  assert.equal(variables.episodesMin, 12);
  assert.equal(variables.episodesMax, 25);
  assert.equal(document.querySelector('input[type="search"]').value, "Example");
  for (const [label, value] of [
    ["Genre", "Isekai"],
    ["Minimum rating", "80"],
    ["Episode count", "standard"],
    ["Sort by", "SCORE_DESC"],
  ])
    assert.equal(
      document.querySelector(`select[aria-label="${label}"]`).value,
      value,
      label,
    );
  await change(
    document.querySelector('select[aria-label="Release year"]'),
    "2028",
  );
  await flush();
  assert.equal(new URLSearchParams(location.search).get("q"), "Example");
  assert.equal(variables.fromDate, 20279999);
  await change(document.querySelector('select[aria-label="Season"]'), "SUMMER");
  await flush();
  assert.equal(variables.season, "SUMMER");
  assert.equal(variables.seasonYear, 2028);
  assert.equal(variables.fromDate, undefined);
});

test("Hentai browse results are returned but blurred until sign-in and 18+ confirmation", async () => {
  history.replaceState({}, "", "/anime?genre=Hentai");
  let requests = 0;
  globalThis.fetch = async (_raw, options) => {
    requests += 1;
    const { query, variables } = JSON.parse(options.body);
    assert.match(query, /isAdult: true/);
    assert.match(query, /genre: \$genre/);
    assert.equal(variables.genre, "Hentai");
    return Response.json({ data: { Page: {
      pageInfo: { hasNextPage: false },
      media: [{
        id: 99,
        isAdult: true,
        title: { english: "Overflow" },
        genres: ["Hentai"],
        format: "OVA",
        status: "FINISHED",
        startDate: { year: 2020 },
      }],
    } } });
  };
  await show("anime");
  await flush();
  assert.equal(requests, 1);
  assert.equal(new URLSearchParams(location.search).get("genre"), "Hentai");
  assert.match(document.body.textContent, /18\+ content/);
  assert.match(document.body.textContent, /Sign in with AniList/);
  assert.match(document.body.textContent, /Overflow/);
  assert.equal(document.querySelector('[aria-hidden="true"]')?.classList.contains("blur-xl"), true);
});

test("the 18+ confirmation uses the requested two-step warning before unblurring", async () => {
  localStorage.setItem("animeastral_anilist_token", "test-token");
  globalThis.fetch = async (_raw, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    const query = body?.query || "";
    if (query.includes("Viewer"))
      return Response.json({ data: { Viewer: { id: 808, name: "AdultTester", statistics: {} } } });
    if (query.includes("MediaListCollection"))
      return Response.json({ data: { anime: { lists: [] }, manga: { lists: [] } } });
    assert.match(query, /isAdult: true/);
    return Response.json({ data: { Page: {
      pageInfo: { hasNextPage: false },
      media: [{
        id: 99,
        isAdult: true,
        title: { english: "Overflow" },
        genres: ["Hentai"],
        format: "OVA",
        status: "FINISHED",
        startDate: { year: 2020 },
      }],
    } } });
  };
  history.replaceState({}, "", "/anime?genre=Hentai");
  await show("anime");
  await flush(100);
  await flush();
  assert.match(document.body.textContent, /I am 18 or older/);
  await click([...document.querySelectorAll("button")].find((button) => button.textContent.includes("I am 18 or older")));
  assert.match(document.body.textContent, /Are you sure/);
  await click([...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Yes"));
  const warningTexts = [
    /NOO PLS/,
    /Nooo, please think about it/,
    /Pls noo — are you really sure/,
    /Okay, one last warning/,
  ];
  for (let index = 0; index < warningTexts.length; index += 1) {
    assert.match(document.body.textContent, warningTexts[index]);
    assert.equal(localStorage.getItem("animeastral-adult-consent:808"), null);
    if (index < warningTexts.length - 1) {
      await click([...document.querySelectorAll("button")].find((button) => button.textContent.includes("Yes, continue")));
      await flush();
    }
  }
  assert.ok(document.querySelector('[aria-hidden="true"].blur-xl'), "content stays blurred until the last confirmation");
  await click([...document.querySelectorAll("button")].find((button) => button.textContent.includes("I understand — unlock 18+ content")));
  await flush();
  assert.equal(localStorage.getItem("animeastral-adult-consent:808"), "true");
  assert.equal(document.querySelector('[aria-hidden="true"].blur-xl'), null);
  assert.match(document.body.textContent, /Overflow/);
});

test("direct Hentai genre details stay blurred behind the sign-in and age-confirmation gate", async () => {
  history.replaceState({}, "", "/wiki/99");
  const adultTitle = {
    id: 99,
    isAdult: false,
    title: { english: "Private adult title", romaji: "", native: "", display: "Private adult title" },
    description: "Adult synopsis",
    format: "OVA",
    status: "FINISHED",
    genres: ["Hentai"],
    tags: [],
    studios: [],
    relations: [],
    cover: "",
    banner: "",
    score: null,
    popularity: 0,
    favourites: 0,
    year: 2020,
    episodes: 2,
    characters: [],
  };
  await show("wiki", {}, [[["wiki-detail", "99"], adultTitle]]);
  assert.match(document.body.textContent, /18\+ content/);
  assert.match(document.body.textContent, /Private adult title/);
  assert.match(document.body.textContent, /Sign in with AniList/);
  assert.doesNotMatch(document.body.textContent, /Adult synopsis/);
});

test("direct watch links to adult titles remain gated and do not initialize playback", async () => {
  history.replaceState({}, "", "/watch/99");
  const adultTitle = {
    id: 99,
    isAdult: true,
    malId: null,
    title: { english: "Private adult title", romaji: "", native: "", display: "Private adult title" },
    description: "",
    format: "OVA",
    status: "FINISHED",
    genres: ["Hentai"],
    studios: [],
    relations: [],
    cover: "",
    banner: "",
    startDate: { year: 2020 },
    year: 2020,
    episodes: 2,
  };
  await show("watch", {}, [[["wiki-detail", "99"], adultTitle]]);
  assert.match(document.body.textContent, /18\+ content/);
  assert.match(document.body.textContent, /Private adult title/);
  assert.match(document.body.textContent, /Sign in with AniList/);
  assert.equal(document.querySelector("iframe"), null);
});

test("search suggestions support keyboard focus and activation", async () => {
  globalThis.fetch = async (_, options) => {
    const { query, variables } = JSON.parse(options.body);
    return Response.json({
      data: {
        Page: {
          media:
            variables.type === "MANGA" || !query.includes("isAdult: true")
              ? []
              : [{ id: 10, isAdult: true, genres: ["Hentai"], title: { english: "Overflow" } }],
        },
      },
    });
  };
  await show("nav");
  const input = document.querySelector(
    'input[aria-label="Search anime and manga"]',
  );
  await change(input, "Overflow");
  await flush(400);
  await flush();
  await act(async () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    ),
  );
  assert.match(document.activeElement.textContent, /Overflow/);
  assert.match(document.activeElement.getAttribute("aria-label"), /18\+ anime result/);
  assert.ok(document.activeElement.querySelector(".blur-sm"), "adult search suggestion stays blurred");
  await click(document.activeElement);
  assert.equal(location.pathname, "/wiki/10");
});

test("character details use an accessible modal that closes with Escape", async () => {
  history.replaceState({}, "", "/wiki/1");
  const detail = {
    id: 1,
    title: { display: "Anime" },
    description: "",
    format: "TV",
    status: "FINISHED",
    genres: [],
    tags: [],
    studios: [],
    relations: [],
    cover: "",
    banner: "",
    score: null,
    popularity: 0,
    favourites: 0,
    year: 2020,
    episodes: 12,
    characters: [
      { id: 10, name: "Hero", role: "MAIN", image: "", voiceActor: null },
    ],
  };
  const character = {
    id: 10,
    name: { full: "Hero", native: "", alternatives: [] },
    image: "",
    description: "Biography",
    appearances: [],
    age: null,
    gender: null,
    bloodType: null,
  };
  await show("wiki", {}, [
    [["wiki-detail", "1"], detail],
    [["character", 10], character],
  ]);
  const trigger = [...document.querySelectorAll("button")].find((button) =>
    /Hero/.test(button.textContent),
  );
  trigger.focus();
  await click(trigger);
  await flush();
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.match(
    document.querySelector('[role="dialog"]').textContent,
    /Biography/,
  );
  await act(async () =>
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  await flush();
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(
    document.activeElement,
    trigger,
    "closing the modal restores focus to its character button",
  );
});

test("the actual application router reaches movie details and the unified watchlist", async () => {
  history.replaceState({}, "", "/movies/12");
  await show("routes", {}, [
    [
      ["movie-detail", "12"],
      {
        id: 12,
        title: "Upcoming route movie",
        poster: "",
        status: "Post Production",
        releaseDate: "2099-01-01",
        imdbId: "tt123",
        description: "Synopsis",
      },
    ],
  ]);
  await flush();
  assert.match(
    document.querySelector("h1").textContent,
    /Upcoming route movie/,
  );
  assert.equal(document.querySelector("iframe"), null);
  assert.ok(document.querySelector('a.skip-link[href="#main-content"]'));
  await click(document.querySelector('a[href="/watchlist"]'));
  await flush();
  assert.match(document.querySelector("h1").textContent, /Your Watchlist/);

  // Browser back/forward updates the route through popstate without a reload.
  await act(async () => {
    history.pushState({}, "", "/movies/12");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await flush();
  assert.match(document.querySelector("h1").textContent, /Upcoming route movie/);
  await act(async () => {
    history.pushState({}, "", "/watchlist");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await flush();
  assert.match(document.querySelector("h1").textContent, /Your Watchlist/);
});

test("a render error boundary recovers on browser back/forward even when only the query changes", async () => {
  history.replaceState({}, "", "/anime?crash=1");
  const errors = [];
  const originalError = console.error;
  console.error = (...args) => errors.push(args);
  try {
    await show("boundary");
    assert.match(document.querySelector('[role="alert"]').textContent, /This page could not load/);
    assert.ok(errors.some((args) => String(args[0]).includes("Page render failed")));
    await act(async () => {
      history.pushState({}, "", "/anime?recovered=1");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await flush();
    assert.match(document.body.textContent, /Recovered route: \/anime/);
    assert.equal(document.querySelector('[role="alert"]'), null);
  } finally {
    console.error = originalError;
  }
});

test("reset cancels a pending search rather than reintroducing it after debounce", async () => {
  globalThis.fetch = async () =>
    Response.json({ data: { Page: { media: [] } } });
  await show("anime");
  const input = document.querySelector('input[type="search"]');
  await change(input, "Pending search");
  await click(
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Reset filters",
    ),
  );
  assert.equal(input.value, "");
  await flush(400);
  assert.equal(new URLSearchParams(location.search).get("q"), null);
});

test("the player has a skip forward ten seconds control", async () => {
  globalThis.fetch = async (raw) => {
    assert.match(String(raw), /\/api\/mirudl\/play/);
    return Response.json({
      proxyHlsUrl: "/api/proxy/hls?token=test",
      downloadUrl: "/api/download?token=test",
      selectedQuality: "720p",
    });
  };
  await show("player", {
    animeId: "10",
    malId: null,
    titles: ["Example"],
    episodeId: "ep1",
    episodeNumber: 1,
    title: "Example",
    onPrev() {},
    onNext() {},
    hasPrev: false,
    hasNext: true,
    track: "dub",
    onTrackChange() {},
    onFailure(message) {
      throw new Error(message);
    },
    quality: "720p",
    onQualityChange() {},
    onDownload() {},
    downloading: false,
    onCancelDownload() {},
  });
  await flush(80);
  const video = document.querySelector("video");
  await act(async () => video.dispatchEvent(new Event("loadedmetadata")));
  await act(async () => video.dispatchEvent(new Event("canplay")));
  await act(async () => { video.currentTime = 100; });
  const skipButton = [...document.querySelectorAll("button")].find(
    (button) => button.getAttribute("aria-label") === "Skip forward ten seconds",
  );
  assert.ok(skipButton, "skip forward control is visible while watching");
  await click(skipButton);
  assert.equal(video.currentTime, 110);
});

test("retrying Server 3 clears cached search errors before enabling the player again", async () => {
  history.replaceState({}, "", "/watch/10");
  const detail = {
    id: 10,
    malId: null,
    title: { english: "Example", display: "Example" },
    status: "FINISHED",
    format: "TV",
    episodes: 1,
    genres: [],
    studios: [],
    relations: [],
    description: "",
    cover: "",
    banner: "",
    startDate: null,
  };
  let searches = 0;
  globalThis.fetch = async (raw) => {
    const url = new URL(raw, "https://site.test");
    if (url.pathname.includes("/api/catalog/search")) {
      searches++;
      return searches <= 1
        ? Response.json({ error: "Server unavailable" }, { status: 503 })
        : Response.json({
            items: [{ id: "other", title: "Similar but not exact" }],
          });
    }
    if (url.pathname === "/api/anime/episodes/10")
      return Response.json({ episodes: [] });
    throw new Error(`Unexpected request: ${raw}`);
  };
  await show("watch", {}, [
    [["wiki-detail", "10"], detail],
    [["anime-seasons", "10"], []],
  ]);
  await flush(80);
  await flush();
  assert.equal(document.querySelector("#watch-source").value, "2");
  await click(
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Retry Server 3",
    ),
  );
  await flush(80);
  await flush();
  assert.ok(searches >= 2);
  assert.equal(document.querySelector("#watch-source").value, "3");
  assert.match(document.body.textContent, /Select the matching title/);
});

test("movies page lists TV series alongside movies and offers every filter", async () => {
  history.replaceState({}, "", "/movies");
  const requested = [];
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    requested.push(url);
    if (url.pathname === "/3/discover/tv")
      return Response.json({
        results: [
          {
            id: 7,
            name: "The Mentalist",
            first_air_date: "2008-09-23",
            vote_average: 8.1,
            genre_ids: [80],
            popularity: 90,
          },
        ],
        total_pages: 4,
      });
    return Response.json({
      results: [
        {
          id: 3,
          title: "A movie",
          release_date: "2020-01-01",
          vote_average: 7.4,
          genre_ids: [28],
          popularity: 50,
        },
      ],
      total_pages: 2,
    });
  };
  await show("movies");
  await flush();
  assert.deepEqual(
    [...document.querySelectorAll("h2")].map((heading) => heading.textContent),
    ["The Mentalist", "A movie"],
  );
  assert.ok(document.querySelector('a[href="/tv/7"]'));
  assert.ok(document.querySelector('a[href="/movies/3"]'));
  for (const label of [
    "Format",
    "Genre",
    "Release year",
    "Minimum rating",
    "Release schedule",
    "Sort by",
  ])
    assert.ok(document.querySelector(`select[aria-label="${label}"]`), label);
  await change(document.querySelector('select[aria-label="Format"]'), "tv");
  await flush();
  assert.equal(new URLSearchParams(location.search).get("format"), "tv");
  assert.equal(requested.at(-1).pathname, "/3/discover/tv");
  await change(
    document.querySelector('select[aria-label="Minimum rating"]'),
    "8",
  );
  await flush();
  assert.ok(
    requested
      .at(-1)
      .searchParams.get("vote_average.gte")
      .startsWith("8"),
  );
  await change(document.querySelector('select[aria-label="Genre"]'), "Crime");
  await flush();
  assert.equal(requested.at(-1).searchParams.get("with_genres"), "80");
});

test("searching a series title on the movies page returns the series", async () => {
  history.replaceState({}, "", "/movies");
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    assert.equal(url.pathname, "/3/search/multi");
    return Response.json({
      results: [
        {
          id: 7,
          media_type: "tv",
          name: "The Mentalist",
          first_air_date: "2008-09-23",
          vote_average: 8.1,
          genre_ids: [80],
          popularity: 90,
        },
        { id: 8, media_type: "person", name: "Simon Baker" },
      ],
      total_pages: 1,
    });
  };
  await show("movies");
  await change(
    document.querySelector('input[type="search"]'),
    "the mentalist",
  );
  await flush(400);
  await flush();
  assert.ok(document.querySelector('a[href="/tv/7"]'));
  await click(document.querySelector('a[href="/tv/7"]'));
  assert.equal(location.pathname, "/tv/7");
});

test("TV detail page lists episodes and plays only the aired ones", async () => {
  history.replaceState({}, "", "/tv/7");
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    if (url.pathname === "/3/tv/7/season/1")
      return Response.json({
        episodes: [
          { episode_number: 1, name: "Pilot", air_date: "2008-09-23" },
          { episode_number: 2, name: "Future", air_date: "2099-01-01" },
        ],
      });
    assert.equal(url.pathname, "/3/tv/7");
    return Response.json({
      id: 7,
      name: "The Mentalist",
      first_air_date: "2008-09-23",
      status: "Ended",
      overview: "A crime drama.",
      vote_average: 8.1,
      genres: [{ id: 80, name: "Crime" }],
      seasons: [
        { season_number: 0, name: "Specials", episode_count: 2 },
        {
          season_number: 1,
          name: "Season 1",
          episode_count: 23,
          air_date: "2008-09-23",
        },
      ],
      external_ids: { imdb_id: "tt1196946" },
    });
  };
  await show("tv");
  await flush(80);
  await flush();
  assert.match(document.querySelector("h1").textContent, /The Mentalist/);
  assert.equal(document.querySelector("iframe"), null);
  const buttons = [...document.querySelectorAll("button")];
  assert.ok(!buttons.some((button) => /Specials/.test(button.textContent)));
  const aired = buttons.find((button) => /Pilot/.test(button.textContent));
  const future = buttons.find((button) => /Future/.test(button.textContent));
  assert.equal(future.disabled, true);
  await click(aired);
  await flush();
  assert.equal(
    document.querySelector("iframe").src,
    "https://proxy.garageband.rocks/embed/tv/tt1196946/1/1",
  );
});

test("genre and tag chips on an anime page open Browse with that filter", async () => {
  history.replaceState({}, "", "/wiki/1");
  await show("wiki", {}, [
    [
      ["wiki-detail", "1"],
      {
        id: 1,
        title: { display: "Anime" },
        description: "",
        format: "TV",
        status: "FINISHED",
        genres: ["Action", "Fantasy"],
        tags: [{ name: "Male Protagonist", rank: 85 }],
        studios: [],
        relations: [],
        cover: "",
        banner: "",
        score: null,
        popularity: 0,
        favourites: 0,
        year: 2020,
        episodes: 12,
        characters: [],
      },
    ],
  ]);
  await flush();
  const links = [...document.querySelectorAll("a")].map((link) =>
    link.getAttribute("href"),
  );
  assert.ok(links.includes("/anime?genre=Action"));
  assert.ok(links.includes("/anime?genre=Fantasy"));
  assert.ok(links.includes("/anime?tag=Male%20Protagonist"));
});

test("home shows the anime whose episode aired most recently", async () => {
  globalThis.fetch = async (_, options) => {
    const body = options?.body ? JSON.parse(options.body) : null;
    if (body?.query?.includes("airingSchedules"))
      return Response.json({
        data: {
          Page: {
            airingSchedules: [
              {
                id: 1,
                episode: 12,
                airingAt: Math.floor(Date.now() / 1000) - 120,
                media: {
                  id: 21,
                  isAdult: false,
                  title: { english: "New Episode Anime" },
                  coverImage: { large: "" },
                  genres: [],
                  status: "RELEASING",
                  format: "TV",
                  startDate: { year: 2026, month: 10, day: 1 },
                },
              },
            ],
          },
        },
      });
    return Response.json({ data: { Page: { media: [] } }, results: [] });
  };
  await show("latest");
  await flush();
  assert.match(document.body.textContent, /Latest Releases/);
  assert.match(document.body.textContent, /New Episode Anime/);
  assert.match(document.body.textContent, /EP 12/);
  assert.match(document.body.textContent, /2m ago/);
  assert.ok(document.querySelector('a[href="/watch/21"]'));
  await click(document.querySelector('a[href="/anime?status=RELEASING"]'));
  assert.equal(location.pathname, "/anime");
  assert.equal(
    new URLSearchParams(location.search).get("status"),
    "RELEASING",
  );
});

test("the home page includes the latest releases row", async () => {
  history.replaceState({}, "", "/");
  globalThis.fetch = async (_, options) => {
    const body = options?.body ? JSON.parse(options.body) : null;
    if (body?.query?.includes("airingSchedules"))
      return Response.json({
        data: {
          Page: {
            airingSchedules: [
              {
                id: 1,
                episode: 3,
                airingAt: Math.floor(Date.now() / 1000) - 60,
                media: {
                  id: 33,
                  isAdult: false,
                  title: { english: "Home Row Anime" },
                  coverImage: { large: "" },
                  genres: [],
                  status: "RELEASING",
                  format: "TV",
                  startDate: { year: 2026, month: 10, day: 1 },
                },
              },
            ],
          },
        },
      });
    return Response.json({ data: { Page: { media: [] } }, results: [] });
  };
  await show("home");
  await flush(80);
  await flush();
  assert.match(document.body.textContent, /Latest Releases/);
  assert.match(document.body.textContent, /Home Row Anime/);
  assert.ok(document.querySelector('button[aria-label="Hentai (18+)"]') || [...document.querySelectorAll("button")].some((button) => button.textContent.includes("Hentai (18+)")));
});

test("the server picker exposes numbers and capabilities, never provider names", async () => {
  history.replaceState({}, "", "/watch/16");
  const detail = { id: 16, malId: 16, title: { english: "Honey and Clover", display: "Honey and Clover" }, status: "FINISHED", format: "TV", episodes: 24, genres: [], studios: [], relations: [], description: "", cover: "", banner: "", startDate: null };
  globalThis.fetch = async (raw) => {
    throw new Error(`Unexpected request: ${raw}`);
  };
  await show("watch", {}, [
    [["wiki-detail", "16"], detail],
    [["anime-seasons", "16"], []],
  ]);
  await flush(80);
  await flush();

  const servers = [...document.querySelectorAll("#watch-source option")].map((option) => option.textContent.trim());
  assert.deepEqual(servers, ["Server 1", "Server 2", "Server 3", "Server 4", "Server 5"]);

  // Anime sources are keyed by the AniList id, so no lookup should be needed
  // and source 1 should be mounted straight away.
  assert.equal(document.querySelector("#embed-source").value, "1");
  assert.equal(
    document.querySelector("iframe").getAttribute("src"),
    "https://vidbox.ac/watch/anime/16?ep=1",
  );

  const exposed = document.body.innerHTML;
  for (const name of ["VidSrc", "VidBox", "VidPlus", "vidplus", "vidsrc", "MiruDL", "Miru", "MegaPlay", "AniZone", "AniFam", "Gotaku", "Nexus"]) {
    assert.equal(exposed.includes(name), false, `${name} must not be exposed in the UI`);
  }
});

test("Server 1 failure tries verified AniFam backups and allows switching web players", async () => {
  history.replaceState({}, "", "/watch/10");
  const detail = { id: 10, malId: 80, title: { english: "Example", display: "Example" }, status: "FINISHED", format: "TV", episodes: 1, genres: [], studios: [], relations: [], description: "", cover: "", banner: "", startDate: null };
  const requests = [];
  globalThis.fetch = async (raw, opts = {}) => {
    const url = new URL(raw, "https://site.test");
    if (url.pathname === "/api/catalog/search") return Response.json({ items: [{ id: "100", title: "Example" }] });
    if (url.pathname === "/api/catalog/episodes") return Response.json({ error: "offline" }, { status: 503 });
    if (url.hostname === "api.jikan.moe") return Response.json({ data: [], pagination: { last_visible_page: 1 } });
    if (url.pathname === "/api/anifam/search") return Response.json({ data: [{ id: 4, title: "Example" }] });
    if (url.pathname === "/api/anifam/anime/4") return Response.json({ anilist_id: 10 });
    if (url.pathname === "/api/anifam/episodes/4") return Response.json({ data: [{ id: 20, number: 1, has_sub: true }] });
    if (url.pathname === "/api/anifam/play") {
      const body = JSON.parse(opts.body); requests.push(body);
      const servers = [{ index: 0, label: "AniFam" }, { index: 1, label: "Backup Server 1", isWebOnly: true }, { index: 2, label: "Backup Server 2", isWebOnly: true }];
      if (body.serverIndex === undefined) return Response.json({ status: "failed", sourceIndex: 0, servers });
      return Response.json({ status: "ready", mode: "iframe", sourceIndex: body.serverIndex, servers, embedUrl: `https://player.example/${body.serverIndex}` });
    }
    throw new Error(`Unexpected request: ${raw}`);
  };
  await show("watch", {}, [[["wiki-detail", "10"], detail], [["anime-seasons", "10"], []]]);
  await flush(150); await flush(100);
  await pickServer("mirudl");
  await flush(150); await flush(100);
  assert.equal(document.querySelector("#watch-source").value, "4");
  assert.doesNotMatch(document.body.textContent, /AniFam/i);
  assert.equal(document.querySelector('iframe[title^="Alternate player"]').src, "https://player.example/1");
  assert.equal(requests[1].serverIndex, 1);
  await click([...document.querySelectorAll("button")].find((button) => button.textContent === "Source 3 [Web]"));
  await flush(100);
  assert.equal(document.querySelector('iframe[title^="Alternate player"]').src, "https://player.example/2");
});

test("the watch page still renders when a detail response omits titles, studios or genres", async () => {
  history.replaceState({}, "", "/watch/14719");
  // Upstream can answer with partial data (or a cached null). None of it should
  // turn into the generic "This page could not load" render failure.
  const partial = {
    id: 14719,
    malId: null,
    title: {},
    status: "FINISHED",
    format: "TV",
    episodes: 2,
    relations: [],
    description: "",
    cover: "",
    banner: "",
    startDate: null,
  };
  globalThis.fetch = async (raw) => {
    throw new Error(`Unexpected request: ${raw}`);
  };
  await show("watch", {}, [
    [["wiki-detail", "14719"], partial],
    [["anime-seasons", "14719"], null],
  ]);
  await flush(80);
  await flush();
  assert.doesNotMatch(document.body.textContent, /This page could not load/);
  assert.match(document.body.textContent, /Unknown Anime/);
  assert.equal(document.querySelector('a[href="/wiki/14719"]') !== null, true);
  assert.equal(document.querySelectorAll("#watch-season").length, 0);
  // No titles at all means VidSrc cannot look anything up, but the AniList
  // sources need only the id we already have, so Server 1 stays and switches
  // source instead of dropping the episode to Server 4.
  assert.equal(document.querySelector("#watch-source").value, "1");
  assert.equal(document.querySelector("#embed-source").value, "1");
  assert.equal(
    document.querySelector("iframe").getAttribute("src"),
    "https://vidbox.ac/watch/anime/14719?ep=1",
  );
});

test("third-party players sit behind our own shield and cannot navigate the page", async () => {
  const src = "https://megaplay.buzz/stream/ani/14719/1/sub";
  await show("shield", { src, title: "Server 2, episode 1" });
  const frame = document.querySelector("iframe");
  assert.equal(frame.getAttribute("src"), src);
  // Sources detect `sandbox` and refuse to play (megaplay says so outright),
  // so the shield — not the attribute — is what owns the clicks.
  assert.equal(frame.getAttribute("sandbox"), null);
  assert.match(frame.getAttribute("allow") || "", /autoplay/);

  // The shield owns the clicks, so an ad overlay inside the frame never sees them.
  const shield = document.querySelector('[data-testid="embed-shield"]');
  assert.ok(shield, "the click shield covers the embed");
  await click(shield);
  assert.match(document.body.textContent, /Clicks are blocked here/);
  assert.ok(document.querySelector('[data-testid="embed-shield"]'), "a blocked click does not unlock the frame");

  await click(
    [...document.querySelectorAll("button")].find((button) =>
      button.textContent.startsWith("Unlock controls for"),
    ),
  );
  assert.equal(document.querySelector('[data-testid="embed-shield"]'), null);
  assert.match(document.body.textContent, /Controls unlocked/);

  await click(
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Lock now",
    ),
  );
  assert.ok(document.querySelector('[data-testid="embed-shield"]'), "the shield re-arms on demand");
});

test("the ad shield can be switched off and remembers the choice", async () => {
  await show("shield", { src: "https://example.test/embed", title: "Embed" });
  const toggle = [...document.querySelectorAll("button")].find((button) =>
    button.textContent.startsWith("Ad shield"),
  );
  assert.equal(toggle.getAttribute("aria-pressed"), "true");
  await click(toggle);
  assert.equal(document.querySelector('[data-testid="embed-shield"]'), null);
  assert.equal(localStorage.getItem("animeastral-embed-shield-v1"), "off");
  assert.match(document.body.textContent, /Ad shield is off/);
});

test("a tab left open across a deploy offers a refresh instead of breaking later", async () => {
  globalThis.fetch = async (raw) => {
    const url = new URL(raw, "https://site.test");
    if (url.pathname === "/version.json") return Response.json({ build: "build-after-deploy" });
    throw new Error(`Unexpected request: ${raw}`);
  };
  await show("update");
  await flush(50);
  assert.match(document.body.textContent, /A newer version of Animeastral is ready/);
  const refresh = [...document.querySelectorAll("button")].find(
    (button) => button.textContent.trim() === "Refresh",
  );
  assert.ok(refresh, "the visitor can refresh in one tap");
  await click(document.querySelector('button[aria-label="Dismiss update notice"]'));
  assert.doesNotMatch(document.body.textContent, /newer version/);
});

test("no update notice appears while the running build is still the live one", async () => {
  globalThis.fetch = async () => Response.json({ build: "build-under-test" });
  await show("update");
  await flush(50);
  assert.doesNotMatch(document.body.textContent, /newer version/);
});

test("Wiki keeps loading titles page after page until the filters run out", async () => {
  history.replaceState({}, "", "/wiki?genre=Action");
  const requestedPages = [];
  const pageOf = (page) =>
    Array.from({ length: 24 }, (_, index) => ({
      id: page * 100 + index,
      isAdult: false,
      title: { english: `Action title ${page}-${index}`, romaji: null, native: null },
      coverImage: { large: "" },
      bannerImage: null,
      genres: ["Action"],
      averageScore: 80,
      format: "TV",
      episodes: 12,
      seasonYear: 2020,
      startDate: { year: 2020, month: 1, day: 1 },
      status: "FINISHED",
      description: "",
      popularity: 10,
    }));
  globalThis.fetch = async (_raw, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : {};
    if (String(body.query).includes("characters(sort")) {
      return Response.json({ data: { Page: { characters: [] } } });
    }
    const page = Number(body.variables?.page ?? 1);
    requestedPages.push(page);
    return Response.json({
      data: { Page: { media: pageOf(page), pageInfo: { hasNextPage: page < 3 } } },
    });
  };

  await show("wikibrowse");
  await flush(120);
  await flush();
  assert.equal(document.querySelectorAll('a[href^="/wiki/"]').length, 24, "first page renders");
  assert.match(document.body.textContent, /24 titles loaded/);

  const loadMore = [...document.querySelectorAll("button")].find(
    (button) => button.textContent.trim() === "Load more titles",
  );
  assert.ok(loadMore, "the grid offers the next page instead of stopping");

  await click(loadMore);
  await flush(120);
  await flush();
  assert.equal(document.querySelectorAll('a[href^="/wiki/"]').length, 48, "the next page stacks on");
  assert.deepEqual([...new Set(requestedPages)], [1, 2]);

  await click(
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent.trim() === "Load more titles",
    ),
  );
  await flush(120);
  await flush();
  assert.equal(document.querySelectorAll('a[href^="/wiki/"]').length, 72);
  assert.match(document.body.textContent, /End of results/);
  assert.equal(
    [...document.querySelectorAll("button")].some(
      (button) => button.textContent.trim() === "Load more titles",
    ),
    false,
    "no further pages are offered once AniList says there are none",
  );
});
