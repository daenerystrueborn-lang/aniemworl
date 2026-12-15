import test from "node:test";
import assert from "node:assert/strict";
import {
  currentAnimeSeason,
  GENRE_OPTIONS,
  parseFilters,
  updateSearch,
} from "../src/lib/browse-filters.ts";
import { browseMedia } from "../src/lib/browse-media.ts";
import { savedKey, parseWatchlist, upsertSaved } from "../src/lib/watchlist.ts";
import {
  parsePlayerPreferences,
  parseProgress,
  resumePosition,
  readPlaybackPosition,
  savePlaybackPosition,
  savePlayerPreferences,
  readPlayerPreferences,
} from "../src/lib/player-preferences.ts";
import { animeReleaseState, movieReleaseState } from "../src/lib/release.ts";
import { subtitleTrackIndex } from "../src/lib/subtitles.ts";
import { fetchCatalog, parseCatalogFilters } from "../src/lib/tmdb.ts";

test("anime genre selector covers the guide's story, trope, demographic, and maturity groups", () => {
  const values = new Set(GENRE_OPTIONS.map((option) => option.value));
  for (const category of [
    "Action", "Adventure", "Comedy", "Drama", "Fantasy", "Sci-Fi", "Horror",
    "Mystery", "Thriller", "Romance", "Slice of Life", "Sports", "Historical",
    "Military", "Music", "Gourmet", "Psychological", "Isekai", "Reverse Isekai",
    "Mecha", "Mahou Shoujo", "Iyashikei", "Cute Girls Doing Cute Things",
    "Supernatural", "Delinquents", "Sekaikei", "Kaiju", "Kodomomuke", "Shounen",
    "Shoujo", "Seinen", "Josei", "Harem", "Reverse Harem", "Boys Love",
    "Girls Love", "Ecchi",
  ]) assert.ok(values.has(category), `${category} should be available`);
  assert.equal(values.has("Hentai"), false, "Hentai is not available in browse filters");
});

for (const [date, year, season] of [
  ["2026-01-01", 2026, "WINTER"],
  ["2026-03-31", 2026, "WINTER"],
  ["2026-04-01", 2026, "SPRING"],
  ["2026-07-01", 2026, "SUMMER"],
  ["2026-10-01", 2026, "FALL"],
  ["2026-12-31", 2026, "FALL"],
  ["2027-01-01", 2027, "WINTER"],
])
  test(`rankings calculate ${season} from ${date}`, () =>
    assert.deepEqual(currentAnimeSeason(new Date(`${date}T00:00:00Z`)), {
      year,
      season,
    }));

test("shared filters validate values and round-trip without dropping other selections", () => {
  const initial =
    "?q=Re%3AZERO&genre=Isekai&year=2027&status=NOT_YET_RELEASED&format=TV";
  const parsed = parseFilters(initial);
  assert.equal(parsed.q, "Re:ZERO");
  assert.equal(parsed.genre, "Isekai");
  assert.equal(parseFilters("?genre=Hentai&tag=Hentai").genre, "");
  assert.equal(parseFilters("?genre=Hentai&tag=Hentai").tag, "");
  assert.equal(parsed.year, "2027");
  assert.equal(
    parseFilters(updateSearch(initial, { q: "", year: "2028" })).q,
    "",
  );
  assert.equal(
    parseFilters(updateSearch(initial, { q: "", year: "2028" })).genre,
    "Isekai",
  );
  assert.equal(
    parseFilters(updateSearch(initial, { q: "", year: "2028" })).year,
    "2028",
  );
  const invalid = parseFilters(
    "?year=nope&status=bad&genre=<script>&tag=<img>&format=bad&type=bad" +
      "&rating=11&season=monsoon&episodes=many&sort=DROP+TABLE&page=-3",
  );
  assert.deepEqual(invalid, {
    q: "",
    genre: "",
    tag: "",
    year: "",
    season: "",
    status: "",
    format: "",
    rating: "",
    episodes: "",
    sort: "",
    page: 1,
    type: "ANIME",
  });
  assert.equal(parseFilters("?type=MANGA&format=TV").format, "");
  assert.equal(parseFilters("?type=MANGA&format=NOVEL").format, "NOVEL");
  // Genre and tag chips on detail pages link to any name AniList uses.
  assert.equal(parseFilters("?genre=Mahou+Shoujo").genre, "Mahou Shoujo");
  assert.equal(parseFilters("?tag=Male+Protagonist").tag, "Male Protagonist");
});

test("rating, season, episode count, sort and page all reach the API request", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async (_, options) => {
    const { query, variables } = JSON.parse(options.body);
    assert.match(query, /Page\(page: \$page, perPage: \$perPage\)/);
    assert.match(query, /pageInfo \{ hasNextPage \}/);
    assert.match(query, /averageScore_greater: \$minScore/);
    assert.match(query, /season: \$season/);
    assert.match(query, /seasonYear: \$seasonYear/);
    assert.match(query, /episodes_greater: \$episodesMin/);
    assert.match(query, /episodes_lesser: \$episodesMax/);
    assert.match(query, /sort: SCORE_DESC/);
    assert.equal(variables.minScore, 79);
    assert.equal(variables.season, "SUMMER");
    assert.equal(variables.seasonYear, 2026);
    assert.equal(variables.episodesMin, 12);
    assert.equal(variables.episodesMax, 25);
    assert.equal(variables.page, 3);
    return Response.json({
      data: { Page: { pageInfo: { hasNextPage: true }, media: [] } },
    });
  };
  const result = await browseMedia(
    parseFilters("?rating=80&season=SUMMER&year=2026&episodes=standard&sort=SCORE_DESC&page=3"),
  );
  assert.deepEqual(result, { items: [], hasNextPage: true });
});

test("all anime search filters are combined in the API request, including Isekai tags", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async (_, options) => {
    const { query, variables } = JSON.parse(options.body);
    assert.match(query, /tag: \$tag/);
    assert.match(query, /status: \$status/);
    assert.match(query, /format: \$format/);
    assert.match(query, /startDate_greater: \$fromDate/);
    assert.match(query, /startDate_lesser: \$toDate/);
    assert.equal(variables.tag, "Isekai");
    assert.equal(variables.search, "Example");
    assert.equal(variables.status, "NOT_YET_RELEASED");
    assert.equal(variables.format, "TV");
    assert.equal(variables.fromDate, 20269999);
    assert.equal(variables.toDate, 20280000);
    return Response.json({ data: { Page: { media: [] } } });
  };
  await browseMedia(
    parseFilters(
      "?q=Example&genre=Isekai&year=2027&status=NOT_YET_RELEASED&format=TV",
    ),
  );
});

test("unfiltered browse uses trending and API failures propagate to retry UI", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async (_, options) => {
    assert.match(JSON.parse(options.body).query, /sort: TRENDING_DESC/);
    return Response.json({ data: { Page: { media: [] } } });
  };
  assert.deepEqual(await browseMedia(parseFilters("")), {
    items: [],
    hasNextPage: false,
  });
  globalThis.fetch = async () => new Response("", { status: 429 });
  await assert.rejects(browseMedia(parseFilters("?year=2027")), /429/);
});

const saved = {
  id: 1,
  kind: "anime",
  title: "Example",
  cover: "",
  status: "PLANNING",
  savedAt: 1,
};
test("watchlist deduplicates namespaced IDs, validates storage, and preserves movies with the same numeric ID", () => {
  assert.deepEqual(parseWatchlist("{broken"), []);
  assert.deepEqual(parseWatchlist("null"), []);
  const movie = { ...saved, kind: "movie" };
  const entries = upsertSaved(upsertSaved([saved], movie), {
    ...saved,
    title: "Updated",
  });
  assert.equal(entries.length, 2);
  assert.equal(entries[0].title, "Updated");
  assert.notEqual(savedKey(saved), savedKey(movie));
  assert.equal(
    parseWatchlist(
      JSON.stringify([
        saved,
        saved,
        movie,
        { ...saved, id: -1 },
        { ...saved, kind: "invalid" },
      ]),
    ).length,
    2,
  );
});

test("player preferences default safely and validate corrupted or unsupported stored settings", () => {
  assert.equal(parsePlayerPreferences("broken").subtitle, "en");
  const p = parsePlayerPreferences(
    JSON.stringify({
      track: "bad",
      quality: "bad",
      volume: 9,
      autoNext: false,
      subtitle: "off",
      muted: true,
    }),
  );
  assert.deepEqual(p, {
    track: "sub",
    quality: "auto",
    volume: 1,
    autoNext: false,
    subtitle: "off",
    muted: true,
  });
  assert.equal(parsePlayerPreferences('{"quality":"1080p"}').quality, "1080p");
  assert.equal(parsePlayerPreferences("[]").track, "sub");
});

test("resume avoids completed or invalid positions and separates episodes", (t) => {
  const original = globalThis.localStorage;
  t.after(() => {
    if (original) globalThis.localStorage = original;
    else delete globalThis.localStorage;
  });
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value),
  };
  assert.equal(savePlaybackPosition("10", 1, 120, 1400), true);
  assert.equal(readPlaybackPosition("10", 1), 120);
  assert.equal(readPlaybackPosition("10", 2), 0);
  assert.equal(savePlaybackPosition("10", 1, 1395, 1400), true);
  assert.equal(readPlaybackPosition("10", 1), 0);
  assert.equal(resumePosition(Infinity, 100), 0);
  assert.equal(resumePosition(120, 100), 0);
  assert.deepEqual(
    parseProgress('{"x":{},"1:2":{"position":-1,"duration":20,"updatedAt":1}}'),
    {},
  );
  assert.equal(savePlayerPreferences({ track: "dub", quality: "720p" }), true);
  assert.equal(savePlayerPreferences({ subtitle: "es" }), true);
  assert.equal(readPlayerPreferences().quality, "720p");
  assert.equal(readPlayerPreferences().subtitle, "es");
  globalThis.localStorage.setItem = () => {
    throw new Error("Storage blocked");
  };
  assert.equal(savePlayerPreferences({ track: "sub" }), false);
  assert.equal(savePlaybackPosition("10", 2, 120, 1400), false);
});

test("subtitle preference supports another language, fallbacks, and explicit off", () => {
  const tracks = [
    { lang: "en", name: "English" },
    { lang: "es-MX", name: "Spanish" },
  ];
  assert.equal(subtitleTrackIndex(tracks, "es"), 1);
  assert.equal(subtitleTrackIndex(tracks, "fr"), 0);
  assert.equal(subtitleTrackIndex(tracks, "off"), -1);
});

test("official release is distinct from stream availability and cancelled/unknown schedules", () => {
  const now = new Date("2026-12-04T00:00:00Z");
  assert.equal(
    movieReleaseState(
      { status: "Released", releaseDate: "2020-01-01", imdbId: null },
      now,
    ),
    "released",
  );
  assert.equal(
    movieReleaseState(
      { status: "Post Production", releaseDate: "2027-01-01" },
      now,
    ),
    "upcoming",
  );
  assert.equal(movieReleaseState({}, now), "unknown");
  assert.equal(movieReleaseState({ status: "Canceled" }, now), "cancelled");
  assert.equal(animeReleaseState({ status: "CANCELLED" }, now), "cancelled");
  assert.equal(animeReleaseState({ status: "FINISHED" }, now), "released");
});

test("movie and TV catalog applies the same filters to both types, with no per-card IMDb lookups", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const requested = [];
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    requested.push(url.pathname);
    if (url.pathname === "/3/discover/movie") {
      assert.equal(url.searchParams.get("with_genres"), "28");
      assert.equal(url.searchParams.get("primary_release_year"), "2027");
      assert.equal(
        url.searchParams.get("primary_release_date.gte"),
        "2026-12-05",
      );
      assert.equal(url.searchParams.get("vote_average.gte"), "7");
      return Response.json({
        results: [
          {
            id: 1,
            title: "Action movie",
            release_date: "2027-01-01",
            genre_ids: [28],
            popularity: 50,
          },
        ],
        total_pages: 3,
      });
    }
    assert.equal(url.pathname, "/3/discover/tv");
    assert.equal(url.searchParams.get("with_genres"), "10759");
    assert.equal(url.searchParams.get("first_air_date_year"), "2027");
    assert.equal(url.searchParams.get("first_air_date.gte"), "2026-12-05");
    return Response.json({
      results: [
        {
          id: 2,
          name: "Action series",
          first_air_date: "2027-02-01",
          genre_ids: [10759],
          popularity: 80,
        },
      ],
      total_pages: 2,
    });
  };
  const result = await fetchCatalog(
    parseCatalogFilters("?genre=Action&year=2027&status=upcoming&rating=7"),
    new Date("2026-12-04T00:00:00Z"),
  );
  assert.deepEqual(
    result.results.map((item) => [item.mediaType, item.title]),
    [
      ["tv", "Action series"],
      ["movie", "Action movie"],
    ],
  );
  assert.equal(result.pages, 3);
  assert.deepEqual(requested.sort(), ["/3/discover/movie", "/3/discover/tv"]);
});

test("catalog search returns TV series as well as movies and filters the result page", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    assert.equal(url.pathname, "/3/search/multi");
    assert.equal(url.searchParams.get("query"), "the mentalist");
    return Response.json({
      results: [
        {
          id: 1,
          media_type: "tv",
          name: "The Mentalist",
          first_air_date: "2008-09-23",
          genre_ids: [80, 18],
          vote_average: 8.1,
          popularity: 90,
        },
        {
          id: 2,
          media_type: "movie",
          title: "The Mentalist",
          release_date: "2015-01-01",
          genre_ids: [18],
          vote_average: 5.2,
          popularity: 10,
        },
        { id: 3, media_type: "person", name: "Simon Baker" },
      ],
      total_pages: 1,
    });
  };
  const all = await fetchCatalog(parseCatalogFilters("?q=the+mentalist"));
  assert.deepEqual(
    all.results.map((item) => item.mediaType),
    ["tv", "movie"],
  );
  const rated = await fetchCatalog(
    parseCatalogFilters("?q=the+mentalist&rating=8"),
  );
  assert.deepEqual(
    rated.results.map((item) => item.title),
    ["The Mentalist"],
  );
  assert.equal(rated.results[0].mediaType, "tv");
});

test("catalog filters validate values and still understand movie genre ids", () => {
  assert.deepEqual(
    parseCatalogFilters("?genre=28&format=tv&rating=9&sort=random&page=0"),
    {
      q: "",
      genre: "Action",
      year: "",
      status: "",
      format: "tv",
      rating: "",
      sort: "",
      page: 1,
    },
  );
  // A TV-only genre has no movie id, so movies are left out of that listing.
  assert.equal(parseCatalogFilters("?genre=kids").genre, "Kids");
});
