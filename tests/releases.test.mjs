import test from 'node:test';
import assert from 'node:assert/strict';
import { canPlayAnime, canPlayMovie, formatReleaseDate, isValidReleaseDate, todayUtc } from '../src/lib/release.ts';
import { fetchAnticipatedAnime, fetchAnimeDetails } from '../src/lib/anilist.ts';
import { fetchAnticipatedMovies, fetchMovieDetails, fetchMovieByImdb } from '../src/lib/tmdb.ts';

const now = new Date('2026-12-04T12:00:00Z');
const future = { year: 2027, month: 1, day: 1 };

test('anime requires released status, not just a past scheduled date or year', () => {
  for (const status of ['NOT_YET_RELEASED', 'CANCELLED', '', undefined]) {
    assert.equal(canPlayAnime({ status, startDate: { year: 2025, month: 1, day: 1 } }, now), false);
  }
  for (const status of ['RELEASING', 'FINISHED', 'HIATUS']) {
    assert.equal(canPlayAnime({ status, startDate: future }, now), false);
    assert.equal(canPlayAnime({ status, startDate: { year: 2026, month: 12, day: 5 } }, now), false);
    assert.equal(canPlayAnime({ status, startDate: { year: 2026, month: 12, day: 4 } }, now), true);
    assert.equal(canPlayAnime({ status }, now), true);
  }
});

test('movie playback fails closed for future, unknown, malformed and unconfirmed releases', () => {
  const movie = { status: 'Released', releaseDate: '2026-12-04', imdbId: 'tt123' };
  assert.equal(canPlayMovie(movie, now), true);
  for (const patch of [
    { releaseDate: '2026-12-05' }, { releaseDate: null }, { releaseDate: '' },
    { releaseDate: '2026' }, { releaseDate: '2026-02-30' }, { status: 'Post Production' },
    { status: 'In Production' }, { status: 'Canceled' }, { status: '' }, { imdbId: null },
  ]) assert.equal(canPlayMovie({ ...movie, ...patch }, now), false);
  assert.equal(todayUtc(new Date('2027-01-01T00:30:00+01:00')), '2026-12-31');
  assert.equal(isValidReleaseDate('2028-02-29'), true);
  assert.equal(isValidReleaseDate('2027-02-29'), false);
});

test('release labels retain year/month precision and never invent unknown dates', () => {
  assert.equal(formatReleaseDate(null), 'Release date TBA');
  assert.equal(formatReleaseDate(null, 2027), '2027');
  assert.equal(formatReleaseDate({ year: 2027, month: null, day: null }), '2027');
  assert.equal(formatReleaseDate({ year: 2027, month: 4, day: null }), 'Apr 2027');
  assert.equal(formatReleaseDate({ year: 2027, month: 4, day: 9 }), '9 Apr 2027');
  assert.equal(formatReleaseDate('2027-04-09'), '9 Apr 2027');
  assert.equal(formatReleaseDate('invalid'), 'Release date TBA');
});

function mockFetch(t, handler) {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = handler;
}

test('anticipated anime requests only unreleased anime ranked by popularity and maps release metadata', async t => {
  mockFetch(t, async (_, options) => {
    const { query } = JSON.parse(options.body);
    assert.match(query, /status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false/);
    assert.match(query, /startDate \{ year month day \}/);
    return Response.json({ data: { Page: { media: [{ id: 1, title: { english: 'Upcoming anime' }, status: 'NOT_YET_RELEASED', startDate: future, seasonYear: null }] } } });
  });
  const [anime] = await fetchAnticipatedAnime();
  assert.equal(anime.year, 2027);
  assert.deepEqual(anime.startDate, future);
  assert.equal(canPlayAnime(anime, now), false);
});

test('anime detail preserves release metadata used by the direct watch-route guard', async t => {
  mockFetch(t, async (_, options) => {
    assert.match(JSON.parse(options.body).query, /startDate \{ year month day \}/);
    return Response.json({ data: { Media: { id: 1, status: 'NOT_YET_RELEASED', startDate: future } } });
  });
  const anime = await fetchAnimeDetails(1);
  assert.deepEqual(anime.startDate, future);
  assert.equal(canPlayAnime(anime, now), false);
});

test('anticipated movies use future full dates rather than current year and need no IMDb lookup', async t => {
  let requests = 0;
  mockFetch(t, async raw => {
    requests++;
    const url = new URL(raw);
    assert.equal(url.pathname, '/3/discover/movie');
    assert.equal(url.searchParams.get('primary_release_date.gte'), '2026-12-05');
    assert.equal(url.searchParams.get('sort_by'), 'popularity.desc');
    assert.equal(url.searchParams.get('include_adult'), 'false');
    return Response.json({ results: [
      { id: 1, title: 'Future movie', release_date: '2026-12-18' },
      { id: 2, title: 'Next year', release_date: '2027-05-01' },
      { id: 3, title: 'Already out', release_date: '2026-12-03' },
      { id: 4, title: 'Unknown', release_date: '' },
    ] });
  });
  const movies = await fetchAnticipatedMovies(now);
  assert.deepEqual(movies.map(movie => movie.id), [1, 2]);
  assert.equal(requests, 1);
  assert.equal(canPlayMovie(movies[0], now), false);
});

test('IMDb search selections are verified against full movie details before playback', async t => {
  mockFetch(t, async raw => {
    const url = new URL(raw);
    if (url.pathname.includes('/find/')) return Response.json({ movie_results: [{ id: 12 }] });
    assert.equal(url.pathname, '/3/movie/12');
    return Response.json({ id: 12, title: 'Upcoming movie', status: 'Post Production', release_date: '2026-12-18', imdb_id: 'tt123' });
  });
  const movie = await fetchMovieByImdb('tt123');
  assert.equal(movie.status, 'Post Production');
  assert.equal(canPlayMovie(movie, now), false);
});

test('movie verification rejects identity mismatches and propagates API errors', async t => {
  mockFetch(t, async raw => new URL(raw).pathname.includes('/find/')
    ? Response.json({ movie_results: [{ id: 12 }] })
    : Response.json({ id: 12, imdb_id: 'tt999', status: 'Released', release_date: '2020-01-01' }));
  await assert.rejects(fetchMovieByImdb('tt123'), /identity/);
  globalThis.fetch = async () => new Response('', { status: 503 });
  await assert.rejects(fetchAnticipatedMovies(now), /movie information/);
  await assert.rejects(fetchMovieDetails('12'), /movie information/);
  await assert.rejects(fetchAnticipatedAnime(), /AniList error/);
});
