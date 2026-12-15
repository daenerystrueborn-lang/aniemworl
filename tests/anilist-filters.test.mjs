import test from 'node:test';
import assert from 'node:assert/strict';
import { searchAnime, fetchTrending, fetchAnimeGenres } from '../src/lib/anilist.ts';

function mockAniList(t, inspect) {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://graphql.anilist.co');
    inspect(JSON.parse(options.body));
    return Response.json({ data: { Page: { media: [{
      id: 21355, title: { english: 'Re:ZERO' }, genres: ['Fantasy'],
    }] } } });
  };
}

for (const category of ['Isekai', 'Historical', 'Military', 'School', 'Action', 'Sci-Fi', 'Psychological']) {
  for (const type of ['ANIME', 'MANGA']) {
    for (const q of ['', 'Re:ZERO']) {
      test(`search ${type} ${category} ${q || '(browse)'}`, async t => {
        const field = ['Isekai', 'Historical', 'Military', 'School'].includes(category) ? 'tag' : 'genre';
        mockAniList(t, ({ query, variables }) => {
          assert.match(query, new RegExp(`\\$${field}: String`));
          assert.match(query, new RegExp(`${field}: \\$${field}`));
          assert.equal(variables[field], category);
          assert.equal(variables[field === 'tag' ? 'genre' : 'tag'], undefined);
          assert.equal(variables.type, type);
          assert.equal(variables.search, q || undefined);
          assert.match(query, q ? /sort: SEARCH_MATCH/ : /sort: POPULARITY_DESC/);
        });
        const result = await searchAnime({ genre: category, type, q });
        assert.equal(result.data[0].title, 'Re:ZERO');
      });
    }
  }
}

test('trending tag filters combine with airing and format filters', async t => {
  mockAniList(t, ({ query, variables }) => {
    assert.match(query, /tag: \$tag/);
    assert.match(query, /status: \$status/);
    assert.match(query, /format: \$format/);
    assert.deepEqual(variables, { type: 'ANIME', perPage: 24, tag: 'Isekai', status: 'RELEASING', format: 'TV' });
  });
  await fetchTrending({ genre: 'Isekai', status: 'RELEASING', format: 'TV', perPage: 24 });
});

test('Hentai genre browsing uses the adult genre only when explicitly selected', async t => {
  mockAniList(t, ({ query, variables }) => {
    assert.match(query, /genre: \$genre/);
    assert.doesNotMatch(query, /tag: \$tag/);
    assert.match(query, /isAdult: true/);
    assert.equal(variables.genre, 'Hentai');
    assert.equal(variables.tag, undefined);
  });
  await searchAnime({ genre: 'Hentai', type: 'ANIME' });
});

test('Hentai text searches stay in the explicitly adult category', async t => {
  mockAniList(t, ({ query, variables }) => {
    assert.match(query, /search: \$search/);
    assert.match(query, /genre: \$genre/);
    assert.match(query, /isAdult: true/);
    assert.equal(variables.search, 'sample');
    assert.equal(variables.genre, 'Hentai');
  });
  await searchAnime({ q: 'sample', genre: 'Hentai', type: 'ANIME' });
});

test('search results expose the adult classification for UI gating', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (_url, options) => {
    const { query } = JSON.parse(options.body);
    assert.match(query, /isAdult/);
    return Response.json({ data: { Page: { media: [{
      id: 99, isAdult: true, title: { english: 'Adult title' }, genres: ['Hentai'],
    }] } } });
  };
  const result = await searchAnime({ q: 'Adult title', type: 'ANIME' });
  assert.equal(result.data[0].isAdult, true);
});

test('recommendation fallback fetches only the watched anime genre fields', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://graphql.anilist.co');
    const { query, variables } = JSON.parse(options.body);
    assert.ok(query.includes('Media(id: $id, type: ANIME) { genres }'));
    assert.doesNotMatch(query, /characters|relations/);
    assert.deepEqual(variables, { id: 123 });
    return Response.json({ data: { Media: { genres: ['Comedy', 'Hentai'] } } });
  };
  assert.deepEqual(await fetchAnimeGenres(123), ['Comedy', 'Hentai']);
});

test('text searches include 18+ titles while filter-only browsing stays SFW', async t => {
  mockAniList(t, ({ query, variables }) => {
    assert.match(query, /search: \$search/);
    assert.match(query, /sort: SEARCH_MATCH/);
    assert.match(query, /\bisAdult\b/);
    assert.doesNotMatch(query, /media\([^)]*isAdult\s*:/);
    assert.equal(variables.search, 'overflow');
  });
  await searchAnime({ q: 'overflow', type: 'ANIME' });

  mockAniList(t, ({ query }) => {
    assert.doesNotMatch(query, /search:/);
    assert.match(query, /sort: POPULARITY_DESC/);
    assert.match(query, /isAdult: false/);
  });
  await searchAnime({ genre: 'Comedy', type: 'ANIME' });
});

test('unfiltered trending does not add a category constraint', async t => {
  mockAniList(t, ({ query, variables }) => {
    assert.doesNotMatch(query, /(?:tag|genre): \$/);
    assert.deepEqual(variables, { type: 'ANIME', perPage: 10 });
  });
  await fetchTrending();
});

test('API failures reject instead of returning an empty search result', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => Response.json({ errors: [{ message: 'Rate limited' }] });
  await assert.rejects(searchAnime({ genre: 'Isekai' }), /Rate limited/);
});
