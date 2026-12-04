import test from 'node:test';
import assert from 'node:assert/strict';
import { collectSeasonChain, labelSeasons } from '../src/lib/anime-seasons.ts';
import { fetchAnimeSeasons } from '../src/lib/anilist.ts';

const entry = (id, title, year, relations = [], format = 'TV') => ({
  id, title, year, startDate: `${year}-01-01`, format, relations,
});
const rel = (id, relationType, type = 'ANIME') => ({ id, relationType, type });
const haikyu = [
  entry(1, 'HAIKYU!!', 2014, [rel(2, 'SEQUEL'), rel(90, 'SIDE_STORY'), rel(91, 'ADAPTATION', 'MANGA')]),
  entry(2, 'HAIKYU!! 2nd Season', 2015, [rel(1, 'PREQUEL'), rel(3, 'SEQUEL')]),
  entry(3, 'HAIKYU!! 3rd Season', 2016, [rel(2, 'PREQUEL'), rel(4, 'SEQUEL')]),
  entry(4, 'HAIKYU!! TO THE TOP', 2020, [rel(3, 'PREQUEL'), rel(5, 'SEQUEL')]),
  entry(5, 'HAIKYU!! TO THE TOP Part 2', 2020, [rel(4, 'PREQUEL'), rel(6, 'SEQUEL')]),
  entry(6, 'HAIKYU!! The Dumpster Battle', 2024, [rel(5, 'PREQUEL')], 'MOVIE'),
];

for (const start of [1, 3, 5]) {
  test(`discovers all four seasons and split cour starting from entry ${start}`, async () => {
    const requested = [];
    const chain = await collectSeasonChain(start, async ids => {
      requested.push(...ids);
      return ids.map(id => haikyu.find(item => item.id === id));
    });
    assert.deepEqual(chain.map(item => item.id), [1, 2, 3, 4, 5]);
    assert.equal(new Set(requested).size, requested.length);
    assert.ok(!requested.includes(90) && !requested.includes(91));
    const labels = labelSeasons(chain).map(item => item.label);
    assert.match(labels[0], /^Season 1 — HAIKYU!! \(2014\)$/);
    assert.match(labels[1], /^Season 2 —/);
    assert.match(labels[2], /^Season 3 —/);
    assert.match(labels[3], /^Season 4 —/);
    assert.match(labels[4], /^Season 4 · Part 2 —/);
  });
}

test('follows continuity even with missing release dates and bridges non-season entries', async () => {
  const items = [
    entry(30, 'Example', null, [rel(20, 'SEQUEL')]),
    entry(20, 'Bridge', null, [rel(30, 'PREQUEL'), rel(10, 'SEQUEL')], 'OVA'),
    entry(10, 'Example Season 2', null, [rel(20, 'PREQUEL')]),
  ];
  const chain = await collectSeasonChain(10, async ids => ids.map(id => items.find(item => item.id === id)));
  assert.deepEqual(chain.map(item => item.id), [30, 10]);
});

test('failed or missing relations do not silently produce a partial season list', async () => {
  await assert.rejects(collectSeasonChain(1, async ids => ids.includes(1) ? [haikyu[0]] : []), /complete season list/);
  await assert.rejects(collectSeasonChain(1, async () => { throw new Error('Rate limited'); }), /Rate limited/);
});

test('malformed cycles terminate without duplicate seasons', async () => {
  const items = [entry(1, 'One', 2020, [rel(2, 'SEQUEL')]), entry(2, 'Two', 2021, [rel(1, 'SEQUEL')])];
  const chain = await collectSeasonChain(1, async ids => ids.map(id => items.find(item => item.id === id)));
  assert.deepEqual(chain.map(item => item.id), [1, 2]);
});

test('AniList season loader batches frontier IDs and maps results into season labels', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://graphql.anilist.co');
    const { query, variables } = JSON.parse(options.body);
    assert.match(query, /media\(id_in: \$ids, type: ANIME\)/);
    return Response.json({ data: { Page: { media: variables.ids.map(id => {
      const item = haikyu.find(value => value.id === id);
      return {
        id, title: { english: item.title }, format: item.format, seasonYear: item.year,
        startDate: { year: item.year, month: 1, day: 1 },
        relations: { edges: item.relations.map(relation => ({ relationType: relation.relationType, node: { id: relation.id, type: relation.type } })) },
      };
    }) } } });
  };
  const seasons = await fetchAnimeSeasons(3);
  assert.equal(seasons.length, 5);
  assert.match(seasons[4].label, /^Season 4 · Part 2 —/);
});
