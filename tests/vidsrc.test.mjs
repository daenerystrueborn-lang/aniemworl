import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVidBoxUrl,
  buildVidPlusUrl,
  buildVidSrcUrl,
  findVidSrcTarget,
  parseSeasonFromTitle,
  pickSeasonForEpisode,
  pickTmdbMatch,
  VIDBOX_HOSTS,
  VIDPLUS_HOSTS,
  VIDSRC_HOSTS,
} from '../src/lib/vidsrc.ts';

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

test('season is read from the usual anime title shapes', () => {
  assert.equal(parseSeasonFromTitle(['Frieren: Beyond Journey\'s End Season 2']), 2);
  assert.equal(parseSeasonFromTitle(['Attack on Titan 2nd Season']), 2);
  assert.equal(parseSeasonFromTitle(['Demon Slayer: Part 3']), 3);
  assert.equal(parseSeasonFromTitle(['One Piece S21']), 21);
  assert.equal(parseSeasonFromTitle(['Fool Night']), null);
  assert.equal(parseSeasonFromTitle([]), null);
});

test('a season is only guessed when the answer is unambiguous', () => {
  const seasons = [
    { seasonNumber: 0, episodeCount: 3 }, // specials never count
    { seasonNumber: 1, episodeCount: 12 },
    { seasonNumber: 2, episodeCount: 12 },
  ];
  assert.deepEqual(pickSeasonForEpisode(seasons, 5, 2), { season: 2, reason: 'from title' });
  assert.deepEqual(pickSeasonForEpisode([{ seasonNumber: 1, episodeCount: 24 }], 7, null), { season: 1, reason: 'only season' });
  // Two real seasons and no season in the title: play their picker instead of
  // silently showing the wrong episode.
  assert.deepEqual(pickSeasonForEpisode(seasons, 5, null), { season: null, reason: 'ambiguous (2 seasons)' });
  assert.deepEqual(pickSeasonForEpisode([], 1, null), { season: null, reason: 'no seasons listed' });
});

test('embed urls match the documented VidSrc formats', () => {
  assert.equal(VIDSRC_HOSTS[0], 'vidsrc.tw');
  assert.equal(
    buildVidSrcUrl('vidsrc.tw', { tmdbId: 21, mediaType: 'tv', title: 'One Piece', season: 2, episode: 5 }),
    'https://vidsrc.tw/embed/tv/21/2/5?autonext=1',
  );
  // No season means their own picker (it also resumes the last watched episode).
  assert.equal(
    buildVidSrcUrl('vidsrc.sh', { tmdbId: 21, mediaType: 'tv', title: 'One Piece', season: null, episode: null }),
    'https://vidsrc.sh/embed/tv/21?autonext=1',
  );
  assert.equal(
    buildVidSrcUrl('https://vidsrc.icu/some/path', { tmdbId: 99, mediaType: 'movie', title: 'Iron Man 3', season: null, episode: null }),
    'https://vidsrc.icu/embed/movie/99',
  );
});

test('TMDB matches prefer the exact title and reject loose ones', () => {
  const results = [
    { id: 1, name: 'Bleach' },
    { id: 2, name: 'Bleach: Thousand-Year Blood War' },
    { id: 3, name: 'Bleach the Movie: Memories of Nobody' },
  ];
  assert.equal(pickTmdbMatch(results, ['Bleach'])?.id, 1);
  assert.equal(pickTmdbMatch([{ id: 9, name: 'Something Else Entirely' }], ['Frieren']), null);
  assert.equal(pickTmdbMatch([], ['Frieren']), null);
});

test('a series resolves to a TMDB id and the right season', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const seen = [];
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    seen.push(url.pathname);
    assert.equal(url.searchParams.get('api_key')?.length > 10, true, 'TMDB key is sent');
    if (url.pathname === '/3/search/tv') {
      return json({ results: [{ id: 209867, name: 'Frieren: Beyond Journey\'s End', popularity: 90 }] });
    }
    if (url.pathname === '/3/tv/209867') {
      return json({ seasons: [{ season_number: 1, episode_count: 28 }, { season_number: 2, episode_count: 12 }] });
    }
    throw new Error(`unexpected ${url.pathname}`);
  };

  const target = await findVidSrcTarget({ titles: ['Frieren Season 2', 'Frieren'], episode: 3, mediaType: 'tv' });
  assert.deepEqual(target, { tmdbId: 209867, mediaType: 'tv', title: 'Frieren: Beyond Journey\'s End', season: 2, episode: 3 });
  assert.deepEqual(seen, ['/3/search/tv', '/3/tv/209867']);
});

test('a movie resolves without any season lookup', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    if (url.pathname === '/3/search/movie') return json({ results: [{ id: 68721, title: 'Iron Man 3' }] });
    throw new Error(`unexpected ${url.pathname}`);
  };
  const target = await findVidSrcTarget({ titles: ['Iron Man 3'], episode: 1, mediaType: 'movie' });
  assert.deepEqual(target, { tmdbId: 68721, mediaType: 'movie', title: 'Iron Man 3', season: null, episode: null });
});

test('missing titles and missing matches fail with a readable reason', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });

  await assert.rejects(() => findVidSrcTarget({ titles: ['  '], episode: 1, mediaType: 'tv' }), /no name to search by/);

  globalThis.fetch = async () => json({ results: [] });
  await assert.rejects(() => findVidSrcTarget({ titles: ['Obscure Thing'], episode: 1, mediaType: 'tv' }), /no TMDB match/);

  globalThis.fetch = async () => json({}, 500);
  await assert.rejects(() => findVidSrcTarget({ titles: ['Anything'], episode: 1, mediaType: 'tv' }), /TMDB returned HTTP 500/);

  globalThis.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(() => findVidSrcTarget({ titles: ['Anything'], episode: 1, mediaType: 'tv' }), /Could not reach TMDB/);
});

test('VidPlus builds an AniList-keyed url with no lookup involved', () => {
  assert.equal(
    buildVidPlusUrl('player.vidplus.to', 21, 3, false),
    'https://player.vidplus.to/embed/anime/21/3?dub=false&autoplay=true&autonext=true',
  );
  assert.equal(
    buildVidPlusUrl('https://vidplus.to/some/path', 21, 1, true),
    'https://vidplus.to/embed/anime/21/1?dub=true&autoplay=true&autonext=true',
  );
  assert.equal(VIDPLUS_HOSTS[0], 'player.vidplus.to');
  for (const host of VIDPLUS_HOSTS) {
    assert.match(buildVidPlusUrl(host, 1, 1, false), /^https:\/\/[a-z.]+\/embed\/anime\/1\/1\?/);
  }
});

test('VidBox builds an AniList-keyed watch url, the route that actually answers', () => {
  assert.equal(buildVidBoxUrl('vidbox.ac', 16, 7), 'https://vidbox.ac/watch/anime/16?ep=7');
  assert.equal(buildVidBoxUrl('https://vidbox.ac/dir', 16, 1), 'https://vidbox.ac/watch/anime/16?ep=1');
  assert.deepEqual([...VIDBOX_HOSTS], ['vidbox.ac']);
});
