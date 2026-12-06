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
    import { Router, Route } from 'wouter';
    import { AuthProvider } from './src/lib/auth-context';
    import { useUrlFilters } from './src/hooks/useUrlFilters';
    import SaveTitleButton from './src/components/SaveTitleButton';
    import Watchlist from './src/pages/watchlist';
    import Anime from './src/pages/anime';
    import Movies from './src/pages/movies';
    import MoviePlayback from './src/components/MoviePlayback';
    import MiruPlayer from './src/components/MiruPlayer';
    import WatchPage from './src/pages/watch';
    import NavBar from './src/components/NavBar';
    import Wiki from './src/pages/wiki-detail';
    import Rankings from './src/pages/rankings';
    import { RouterInner } from './src/App';
    function Filters() {
      const { filters, input, setInput, update } = useUrlFilters();
      return <><input aria-label="Filter probe" value={input} onChange={e => setInput(e.target.value)} /><button onClick={() => update({ genre: '' })}>Clear genre</button><output>{JSON.stringify(filters)}</output></>;
    }
    export function mount(name, props = {}, cached = []) {
      const Component = { save: SaveTitleButton, watchlist: Watchlist, anime: Anime, movies: Movies, playback: MoviePlayback, player: MiruPlayer, filters: Filters, nav: NavBar, wiki: Wiki, rankings: Rankings, routes: RouterInner, watch: WatchPage }[name];
      const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: Infinity, refetchOnWindowFocus: false } } });
      for (const [key, data] of cached) client.setQueryData(key, data);
      const root = createRoot(document.getElementById('root'));
      root.render(<QueryClientProvider client={client}><AuthProvider><Router>{name === "routes" ? <Component /> : <Route path={name === "wiki" ? "/wiki/:id" : name === "watch" ? "/watch/:id" : "/anime"}><Component {...props} /></Route>}</Router></AuthProvider></QueryClientProvider>);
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
    "import.meta.env": JSON.stringify({ BASE_URL: "/", VITE_API_URL: "" }),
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

test("anime browse sends URL filters together and restores them in visible controls", async () => {
  history.replaceState(
    {},
    "",
    "/anime?q=Example&genre=Isekai&year=2027&format=TV&status=NOT_YET_RELEASED",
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
  assert.equal(document.querySelector('input[type="search"]').value, "Example");
  assert.equal(
    document.querySelector('select[aria-label="Genre"]').value,
    "Isekai",
  );
  await change(
    document.querySelector('select[aria-label="Release year"]'),
    "2028",
  );
  await flush();
  assert.equal(new URLSearchParams(location.search).get("q"), "Example");
  assert.equal(variables.fromDate, 20279999);
});

test("search suggestions support keyboard focus and activation", async () => {
  globalThis.fetch = async (_, options) => {
    const { variables } = JSON.parse(options.body);
    return Response.json({
      data: {
        Page: {
          media:
            variables.type === "MANGA"
              ? []
              : [{ id: 10, title: { english: "Keyboard title" } }],
        },
      },
    });
  };
  await show("nav");
  const input = document.querySelector(
    'input[aria-label="Search anime and manga"]',
  );
  await change(input, "Keyboard");
  await flush(400);
  await flush();
  await act(async () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    ),
  );
  assert.match(document.activeElement.textContent, /Keyboard title/);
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

test("retrying Server 1 clears cached search errors before enabling the player again", async () => {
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
      return searches <= 2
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
  assert.equal(document.querySelector("#watch-source").value, "original");
  await click(
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Retry Server 1",
    ),
  );
  await flush(80);
  await flush();
  assert.ok(searches >= 3);
  assert.equal(document.querySelector("#watch-source").value, "mirudl");
  assert.match(document.body.textContent, /Select the matching title/);
});
