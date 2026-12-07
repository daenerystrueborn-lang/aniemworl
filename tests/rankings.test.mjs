import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMediaToGraph,
  baseTitle,
  collapseByFranchise,
  createFranchiseGraph,
  dedupeRankings,
  rankingKey,
  unexpandedIds,
} from '../src/lib/rankings.ts';
import { clearFranchiseCache, fetchRankings } from '../src/lib/anilist.ts';

test('baseTitle keeps only the anime name', () => {
  assert.equal(baseTitle('Gintama Season 3'), 'Gintama');
  assert.equal(baseTitle('Gintama: THE VERY FINAL'), 'Gintama');
  assert.equal(baseTitle("Gintama'"), 'Gintama');
  assert.equal(baseTitle('Gintama°'), 'Gintama');
  assert.equal(
    baseTitle('Re:ZERO -Starting Life in Another World- Season 4'),
    'Re:ZERO -Starting Life in Another World',
  );
  assert.equal(baseTitle('Attack on Titan Season 3 Part 2'), 'Attack on Titan');
  assert.equal(baseTitle('Attack on Titan Final Season Part 2'), 'Attack on Titan');
  assert.equal(baseTitle('Attack on Titan: The Final Chapters'), 'Attack on Titan');
  assert.equal(baseTitle('Haikyu!! 2nd Season'), 'Haikyu!!');
  assert.equal(baseTitle('Fruits Basket: The Final'), 'Fruits Basket');
  assert.equal(baseTitle('Initial D Second Stage'), 'Initial D');
  assert.equal(baseTitle('Nisekoi:'), 'Nisekoi');
});

test('baseTitle leaves names that are not season markers alone', () => {
  assert.equal(baseTitle('Fullmetal Alchemist: Brotherhood'), 'Fullmetal Alchemist: Brotherhood');
  assert.equal(baseTitle("Frieren: Beyond Journey's End"), "Frieren: Beyond Journey's End");
  assert.equal(baseTitle('Made in Abyss: Golden City of the Scorching Sun'), 'Made in Abyss: Golden City of the Scorching Sun');
  assert.equal(baseTitle('K-ON!'), 'K-ON!');
  assert.equal(baseTitle('The Final'), 'The Final');
});

test('rankingKey groups punctuation and spacing variants', () => {
  assert.equal(rankingKey('K-ON!'), rankingKey('K On'));
  assert.equal(rankingKey('Gintama Season 3'), rankingKey('Gintama'));
  assert.notEqual(rankingKey('Naruto'), rankingKey('Naruto: Shippuden'));
});

test('dedupeRankings keeps the best-ranked entry under the clean name', () => {
  const items = [
    { id: 1, title: 'Gintama Season 3' },
    { id: 2, title: 'Gintama: THE VERY FINAL' },
    { id: 3, title: 'Attack on Titan Season 3 Part 2' },
    { id: 4, title: 'Attack on Titan' },
  ];
  assert.deepEqual(dedupeRankings(items), [
    { id: 1, title: 'Gintama' },
    { id: 3, title: 'Attack on Titan' },
  ]);
});

// ── Relation fixtures ────────────────────────────────────────────
// Relation edges carry ids only, like the AniList lookup query returns.
const rel = (relationType, id, type = 'ANIME') => ({ relationType, node: { id, type } });
const media = (id, title, format, relations) => ({
  id,
  format,
  title: { english: title },
  averageScore: 90,
  relations: { edges: relations },
});

const database = {
  1: media(1, 'Gintama', 'TV', [rel('SEQUEL', 2)]),
  2: media(2, "Gintama'", 'TV', [rel('PREQUEL', 1), rel('SEQUEL', 3)]),
  3: media(3, 'Gintama Season 3', 'TV', [rel('PREQUEL', 2)]),
  4: media(4, 'Gintama: THE VERY FINAL', 'MOVIE', [rel('PREQUEL', 3)]),
  10: media(10, 'Attack on Titan', 'TV', [rel('SEQUEL', 11)]),
  11: media(11, 'Attack on Titan Season 2', 'TV', [rel('PREQUEL', 10)]),
  12: media(12, 'Attack on Titan Season 3 Part 2', 'TV', [rel('PREQUEL', 11)]),
  20: media(20, 'Re:ZERO -Starting Life in Another World-', 'TV', []),
  21: media(21, 'Re:ZERO -Starting Life in Another World- Season 4', 'TV', [rel('PREQUEL', 20)]),
  30: media(30, 'Chainsaw Man', 'TV', []),
  31: media(31, 'Chainsaw Man – The Movie: Reze Arc', 'MOVIE', [rel('PREQUEL', 30)]),
  40: media(40, "Frieren: Beyond Journey's End", 'TV', []),
  50: media(50, 'Fullmetal Alchemist: Brotherhood', 'TV', [rel('ADAPTATION', 900, 'MANGA')]),
  60: media(60, 'Demon Slayer: Kimetsu no Yaiba', 'TV', []),
  61: media(61, 'Demon Slayer: Mugen Train', 'MOVIE', [rel('PREQUEL', 60)]),
};

function buildGraph(seeds, source = database, rounds = 6) {
  const graph = createFranchiseGraph();
  let pending = seeds;
  for (let round = 0; round < rounds && pending.length; round++) {
    addMediaToGraph(graph, pending.map(id => source[id]).filter(Boolean));
    pending = unexpandedIds(graph, []);
  }
  return graph;
}

test('collapseByFranchise names each show after the root of its relation chain', () => {
  const graph = buildGraph([3, 4, 12, 21, 40]);
  assert.deepEqual(unexpandedIds(graph, []), []);

  const collapsed = collapseByFranchise(
    [
      { id: 3, title: 'Gintama Season 3' },
      { id: 4, title: 'Gintama: THE VERY FINAL' },
      { id: 12, title: 'Attack on Titan Season 3 Part 2' },
      { id: 21, title: 'Re:ZERO -Starting Life in Another World- Season 4' },
      { id: 40, title: "Frieren: Beyond Journey's End" },
    ],
    graph,
  );
  assert.deepEqual(collapsed.map(item => item.title), [
    'Gintama',
    'Attack on Titan',
    'Re:ZERO -Starting Life in Another World',
    "Frieren: Beyond Journey's End",
  ]);
  assert.deepEqual(collapsed.map(item => item.id), [3, 12, 21, 40]);
});

test('collapseByFranchise uses the part two related names share', () => {
  const graph = buildGraph([61]);
  const collapsed = collapseByFranchise(
    [{ id: 61, title: 'Demon Slayer: Mugen Train' }],
    graph,
  );
  assert.deepEqual(collapsed.map(item => item.title), ['Demon Slayer']);
});

test('collapseByFranchise keeps an entry whose name shares nothing with its root', () => {
  const source = {
    1: media(1, 'Naruto', 'TV', [rel('SEQUEL', 2)]),
    2: media(2, 'Naruto: Shippuden', 'TV', [rel('PREQUEL', 1), rel('SEQUEL', 3)]),
    3: media(3, 'Boruto: Naruto Next Generations', 'TV', [rel('PREQUEL', 2)]),
  };
  const collapsed = collapseByFranchise(
    [
      { id: 3, title: 'Boruto: Naruto Next Generations' },
      { id: 2, title: 'Naruto: Shippuden' },
    ],
    buildGraph([3, 2], source),
  );
  assert.deepEqual(collapsed, [{ id: 3, title: 'Boruto: Naruto Next Generations' }]);
});

test('collapseByFranchise falls back to title matching when relations are missing', () => {
  const collapsed = collapseByFranchise(
    [
      { id: 3, title: 'Gintama Season 3' },
      { id: 4, title: 'Gintama: THE VERY FINAL' },
    ],
    createFranchiseGraph(),
  );
  assert.deepEqual(collapsed.map(item => item.title), ['Gintama']);
});

test('collapseByFranchise survives cyclic relations', () => {
  const graph = createFranchiseGraph();
  addMediaToGraph(graph, [
    media(1, 'One', 'TV', [rel('PREQUEL', 2)]),
    media(2, 'Two', 'TV', [rel('PREQUEL', 1)]),
  ]);
  const collapsed = collapseByFranchise([{ id: 1, title: 'One' }, { id: 2, title: 'Two' }], graph);
  assert.equal(collapsed.length, 2);
});

test('collapseByFranchise names long franchises after the shared prefix when a chain is cut short', () => {
  const movies = {};
  for (let id = 1; id <= 30; id++) {
    movies[id] = media(
      id,
      `Detective Conan Movie ${id}: Subtitle ${id}`,
      'MOVIE',
      id > 1 ? [rel('PREQUEL', id - 1)] : [],
    );
  }
  // Only the three newest movies have their relations loaded.
  const graph = buildGraph([30, 29, 28], movies, 1);
  const collapsed = collapseByFranchise(
    [
      { id: 30, title: movies[30].title.english },
      { id: 29, title: movies[29].title.english },
    ],
    graph,
  );
  assert.deepEqual(collapsed.map(item => item.title), ['Detective Conan']);
  assert.deepEqual(collapsed.map(item => item.id), [30]);
});

test('fetchRankings lists each anime once and keeps movies out of the series list', async t => {
  clearFranchiseCache();
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const requests = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://graphql.anilist.co');
    const { query, variables } = JSON.parse(options.body);
    requests.push({ query, variables });
    if (variables.ids) {
      assert.match(query, /media\(id_in: \$ids, type: ANIME\)/);
      return Response.json({
        data: { Page: { media: variables.ids.map(id => database[id]).filter(Boolean) } },
      });
    }
    return Response.json({
      data: {
        Page: {
          media: variables.page === 1
            ? [database[3], database[4], database[12], database[21], database[31], database[40], database[50]]
            : [],
        },
      },
    });
  };

  const { data } = await fetchRankings({ perPage: 5 });
  assert.deepEqual(data.map(item => item.title), [
    'Gintama',
    'Attack on Titan',
    'Re:ZERO -Starting Life in Another World',
    "Frieren: Beyond Journey's End",
    'Fullmetal Alchemist: Brotherhood',
  ]);
  assert.ok(data.every(item => item.format !== 'MOVIE'));
  // Relations are requested for listed entries and the entries they link to,
  // never for movies, standalones or the manga an entry adapts.
  const lookups = requests.filter(request => request.variables.ids).flatMap(request => request.variables.ids);
  assert.deepEqual([...new Set(lookups)].sort((a, b) => a - b), [1, 2, 3, 10, 11, 12, 20, 21, 40, 50]);
});

test('fetchRankings reuses known relations on later requests', async t => {
  clearFranchiseCache();
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const lookups = [];
  globalThis.fetch = async (url, options) => {
    const { variables } = JSON.parse(options.body);
    if (variables.ids) {
      lookups.push(...variables.ids);
      return Response.json({
        data: { Page: { media: variables.ids.map(id => database[id]).filter(Boolean) } },
      });
    }
    return Response.json({ data: { Page: { media: [database[12], database[40]] } } });
  };

  const first = await fetchRankings({ perPage: 5 });
  const second = await fetchRankings({ perPage: 5, sort: 'POPULARITY_DESC' });
  assert.deepEqual(first.data.map(item => item.title), ['Attack on Titan', "Frieren: Beyond Journey's End"]);
  assert.deepEqual(second.data.map(item => item.title), ['Attack on Titan', "Frieren: Beyond Journey's End"]);
  // The second request only needs relations for the entries it has not seen.
  assert.deepEqual(lookups, [12, 40, 11, 10]);
});

test('fetchRankings keeps movies in the movie list, grouped by franchise', async t => {
  clearFranchiseCache();
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, options) => {
    const { variables } = JSON.parse(options.body);
    if (variables.ids) {
      return Response.json({
        data: { Page: { media: variables.ids.map(id => database[id]).filter(Boolean) } },
      });
    }
    assert.equal(variables.format, 'MOVIE');
    return Response.json({ data: { Page: { media: [database[4], database[31]] } } });
  };
  const { data } = await fetchRankings({ perPage: 5, format: 'MOVIE' });
  assert.deepEqual(data.map(item => item.title), ['Gintama', 'Chainsaw Man']);
  assert.deepEqual(data.map(item => item.id), [4, 31]);
});

test('fetchRankings still lists shows when relation lookups fail', async t => {
  clearFranchiseCache();
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, options) => {
    const { variables } = JSON.parse(options.body);
    if (variables.ids) throw new Error('Rate limited');
    return Response.json({
      data: { Page: { media: [database[3], database[4], database[12], database[40]] } },
    });
  };
  const { data } = await fetchRankings({ perPage: 5 });
  assert.deepEqual(data.map(item => item.title), [
    'Gintama',
    'Attack on Titan',
    "Frieren: Beyond Journey's End",
  ]);
});
