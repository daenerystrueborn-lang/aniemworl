import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchAnimeDetails } from '../src/lib/anilist.ts';

function mockDetails(t, media) {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (_, options) => {
    const { query, variables } = JSON.parse(options.body);
    assert.equal(variables.id, 100);
    // The shared lookup must support manga/manhwa IDs, not restrict to anime.
    assert.match(query, /Media\(id: \$id\)/);
    assert.doesNotMatch(query, /type: ANIME/);
    assert.match(query, /description\(asHtml: false\)/);
    assert.match(query, /characters\(sort: ROLE, perPage: 12\)/);
    return Response.json({ data: { Media: media } });
  };
}

test('manhwa API metadata includes synopsis and clickable character identities', async t => {
  mockDetails(t, {
    id: 100, format: 'MANGA', title: { english: 'Example Manhwa' },
    description: '<p>A manhwa synopsis.<br>Second line.</p>',
    characters: { edges: [{
      role: 'MAIN', node: { id: 123, name: { full: 'Main Character' }, image: { large: 'https://example.test/character.jpg' } },
      voiceActors: [],
    }] },
  });
  const result = await fetchAnimeDetails(100);
  assert.equal(result.description, 'A manhwa synopsis.\nSecond line.');
  assert.equal(result.format, 'MANGA');
  assert.deepEqual(result.characters, [{ id: 123, name: 'Main Character', image: 'https://example.test/character.jpg', role: 'MAIN', voiceActor: null }]);
});

test('missing description and character metadata are handled without inventing content', async t => {
  mockDetails(t, { id: 100, format: 'MANGA', description: null, characters: null });
  const result = await fetchAnimeDetails(100);
  assert.equal(result.description, '');
  assert.deepEqual(result.characters, []);
});
