import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeJsStringLiteral,
  extractJsonBlobs,
  extractStreamLink,
  isStreamUrl,
  parseAniZoneEpisode,
  parseAniZoneSearch,
  parseParadiseEpisodes,
  parseParadiseSearch,
  pickBestMatch,
  resolveAniZone,
  scoreTitle,
} from '../api/stream.js';
import handler from '../api/stream.js';
import { validatedStreamUrl } from '../src/lib/anizone.ts';

// Fixtures mirror the real markup: AniZone writes JSON inside a
// JSON.parse('…') literal, with escaped slashes in the stream blob.
const searchPage = `<html><body><script>
  const results = JSON.parse('[{"slug":"jnwmayks","main_title":"Fool Night","episode_count":12,"start_year":2026,"type":"Web"},{"slug":"zm97gdtg","main_title":"Fool Night Special","episode_count":1,"start_year":2026,"type":"Special"}]');
</script></body></html>`;

const episodePage = `<html><body><div id="player"></div><script>
  vidstackPlayer(JSON.parse('{"src":"https:\\/\\/suzaku.xin-cdn.xyz\\/c118c828\\/master.m3u8","poster":"https:\\/\\/anizone.to\\/images\\/poster.jpg","chapters":"https:\\/\\/suzaku.xin-cdn.xyz\\/c118c828\\/chapters.vtt"}'))
</script></body></html>`;

const episodePageWithoutBlob = `<html><body><script>var backup="https:\/\/suzaku.xin-cdn.xyz\/deadbeef\/master.m3u8?token=abc";</script></body></html>`;

const refuse = (reason) => Promise.reject(new Error(reason));
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
const html = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html' } });
const makeRes = () => ({
  statusCode: 0,
  headers: {},
  body: '',
  setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
  end(body) { this.body = body; },
  get payload() { return JSON.parse(this.body); },
});

test('string literals are decoded without eval, including escaped slashes and unicode', () => {
  assert.equal(decodeJsStringLiteral('https:\\/\\/a.b\\/master.m3u8'), 'https://a.b/master.m3u8');
  assert.equal(decodeJsStringLiteral('a\\u002Fb'), 'a/b');
  assert.equal(decodeJsStringLiteral('say \\"hi\\"'), 'say "hi"');
  assert.equal(decodeJsStringLiteral('back\\\\slash'), 'back\\slash');
});

test('JSON blobs are read out of the page in every escaping style', () => {
  assert.deepEqual(extractJsonBlobs(searchPage).at(0), [
    { slug: 'jnwmayks', main_title: 'Fool Night', episode_count: 12, start_year: 2026, type: 'Web' },
    { slug: 'zm97gdtg', main_title: 'Fool Night Special', episode_count: 1, start_year: 2026, type: 'Special' },
  ]);
  assert.equal(extractJsonBlobs(episodePage).at(0).src, 'https://suzaku.xin-cdn.xyz/c118c828/master.m3u8');
  assert.deepEqual(extractJsonBlobs('no data here'), []);
});

test('AniZone search results are reduced to slug/title/episodes', () => {
  const items = parseAniZoneSearch(searchPage);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], { slug: 'jnwmayks', title: 'Fool Night', episodes: 12, year: 2026 });
  assert.deepEqual(parseAniZoneSearch('<html>nothing</html>'), []);
});

test('the exact title wins over a special with the same words', () => {
  const items = parseAniZoneSearch(searchPage);
  assert.equal(pickBestMatch(items, ['Fool Night'])?.slug, 'jnwmayks');
  assert.equal(pickBestMatch(items, ['Unrelated Show']), null);
  assert.ok(scoreTitle('Fool Night', ['fool night']) > scoreTitle('Fool Night Special', ['fool night']));
});

test('the episode page yields a playable m3u8 plus chapter track', () => {
  const stream = parseAniZoneEpisode(episodePage);
  assert.equal(stream.url, 'https://suzaku.xin-cdn.xyz/c118c828/master.m3u8');
  assert.equal(stream.chapters, 'https://suzaku.xin-cdn.xyz/c118c828/chapters.vtt');
});

test('a missing blob still falls back to scanning the raw document', () => {
  const stream = parseAniZoneEpisode(episodePageWithoutBlob);
  assert.equal(stream.url, 'https://suzaku.xin-cdn.xyz/deadbeef/master.m3u8?token=abc');
  assert.equal(parseAniZoneEpisode('<html>nothing</html>'), null);
});

test('only https m3u8 links are accepted as streams', () => {
  assert.equal(isStreamUrl('https://a.b/master.m3u8'), true);
  assert.equal(isStreamUrl('https://a.b/master.m3u8?token=1'), true);
  assert.equal(isStreamUrl('https://a.b/video.mp4'), false);
  assert.equal(isStreamUrl('http://a.b/master.m3u8'), false);
  assert.equal(isStreamUrl('javascript:alert(1)'), false);
  assert.equal(validatedStreamUrl('http://a.b/master.m3u8'), null);
  assert.equal(validatedStreamUrl('not a url'), null);
  assert.equal(validatedStreamUrl('https://a.b/master.m3u8'), 'https://a.b/master.m3u8');
});

test('AnimeParadise search, episodes and the server-action link are parsed', () => {
  const search = parseParadiseSearch({ success: true, data: [{ _id: '6ICnxe6m3XcIBf5E', title: 'Boruto: Naruto Next Generations', link: 'boruto-naruto-next-generations' }] });
  assert.deepEqual(search, [{ id: '6ICnxe6m3XcIBf5E', title: 'Boruto: Naruto Next Generations', slug: 'boruto-naruto-next-generations' }]);

  const episodes = parseParadiseEpisodes({ data: [{ uid: 'eba80124-4c48-4bb7-bbc1-ef1884ae9794', number: '1', origin: '6ICnxe6m3XcIBf5E' }] });
  assert.deepEqual(episodes, [{ uid: 'eba80124-4c48-4bb7-bbc1-ef1884ae9794', number: 1, origin: '6ICnxe6m3XcIBf5E' }]);

  assert.equal(extractStreamLink('0:{"streamLink":"https:\\/\\/cdn.example\\/a.m3u8"}'), 'https://cdn.example/a.m3u8');
  assert.equal(extractStreamLink('nothing here'), null);
  assert.equal(parseParadiseSearch(null).length, 0);
});

test('AniZone resolution walks search → episode page', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const seen = [];
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    seen.push(`${url.host}${url.pathname}`);
    if (url.pathname === '/anime') return html(searchPage);
    if (url.pathname === '/anime/jnwmayks/3') return html(episodePage);
    return refuse('unexpected');
  };
  const result = await resolveAniZone({ titles: ['Fool Night'], episode: 3, deadline: Date.now() + 20000 });
  assert.equal(result.provider, 'anizone');
  assert.equal(result.url, 'https://suzaku.xin-cdn.xyz/c118c828/master.m3u8');
  assert.equal(result.slug, 'jnwmayks');
  assert.deepEqual(seen, ['anizone.to/anime', 'anizone.to/anime/jnwmayks/3']);
});

test('a Cloudflare challenge is reported instead of being mistaken for a match', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => html('<html><title>Just a moment...</title></html>', 403);
  const result = await resolveAniZone({ titles: ['Fool Night'], episode: 1, deadline: Date.now() + 20000 });
  assert.equal(result.error, 'challenge');
});

test('the handler returns the stream and records what it tried on failure', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });

  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    if (url.host === 'anizone.to' && url.pathname === '/anime') return html(searchPage);
    if (url.host === 'anizone.to') return html(episodePage);
    return refuse('unexpected');
  };
  const ok = makeRes();
  await handler({ url: '/?titles=Fool+Night&ep=1', headers: { host: 'localhost' } }, ok);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.payload.ok, true);
  assert.equal(ok.payload.provider, 'anizone');
  assert.equal(ok.payload.url, 'https://suzaku.xin-cdn.xyz/c118c828/master.m3u8');
  assert.equal(ok.headers['cache-control'], 'no-store');

  globalThis.fetch = async () => refuse('offline');
  const failed = makeRes();
  await handler({ url: '/?titles=Fool+Night&ep=1', headers: { host: 'localhost' } }, failed);
  assert.equal(failed.statusCode, 502);
  assert.equal(failed.payload.ok, false);
  assert.deepEqual(failed.payload.tried.map((entry) => entry.provider), ['anizone', 'paradise', 'gotaku', 'nexus']);

  const missing = makeRes();
  await handler({ url: '/?ep=1', headers: { host: 'localhost' } }, missing);
  assert.equal(missing.statusCode, 400);
});

test('a fixed provider is honoured so the two sources can be tested separately', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const hosts = [];
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    hosts.push(url.host);
    if (url.pathname === '/search') {
      return json({ data: [{ _id: 'abc', title: 'Fool Night', link: 'fool-night' }] });
    }
    if (url.pathname === '/anime/abc/episode') return json({ data: [{ uid: 'u1', number: '2', origin: 'abc' }] });
    if (url.pathname === '/watch/u1') return new Response('0:{"streamLink":"https:\\/\\/cdn.example\\/e2.m3u8"}');
    return refuse(`unexpected ${url.pathname}`);
  };
  const res = makeRes();
  await handler({ url: '/?titles=Fool+Night&ep=2&provider=paradise', headers: { host: 'localhost' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.provider, 'paradise');
  assert.equal(res.payload.url, 'https://stream.animeparadise.moe/m3u8?url=https%3A%2F%2Fcdn.example%2Fe2.m3u8');
  assert.ok(!hosts.includes('anizone.to'));
});

test('the client asks our own endpoint and only accepts a resolved https stream', async (t) => {
  const { resolveExtraStream } = await import('../src/lib/anizone.ts');
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });

  let requested = '';
  globalThis.fetch = async (raw) => {
    requested = String(raw);
    return json({ ok: true, provider: 'anizone', url: 'https://suzaku.xin-cdn.xyz/a/master.m3u8', title: 'Fool Night', chapters: null });
  };
  const stream = await resolveExtraStream({ titles: ['Fool Night', 'Fool Night', ' '], episode: 7 });
  assert.equal(stream.url, 'https://suzaku.xin-cdn.xyz/a/master.m3u8');
  assert.equal(stream.provider, 'anizone');
  assert.match(requested, /^\/api\/stream\?/);
  assert.match(requested, /ep=7/);
  assert.match(requested, /titles=Fool\+Night|titles=Fool%20Night/);
  assert.equal(requested.includes('%7C'), false, 'duplicate titles are collapsed before the request');

  globalThis.fetch = async () => json({ ok: false, error: 'No source returned a stream for this episode', tried: [] }, 502);
  await assert.rejects(() => resolveExtraStream({ titles: ['Fool Night'], episode: 1 }), /No source returned a stream/);

  globalThis.fetch = async () => json({ ok: true, url: 'http://insecure.example/a.m3u8' });
  await assert.rejects(() => resolveExtraStream({ titles: ['Fool Night'], episode: 1 }), /unusable stream link/);

  globalThis.fetch = async () => { throw new Error('network down'); };
  await assert.rejects(() => resolveExtraStream({ titles: ['Fool Night'], episode: 1 }), /Could not reach Server 3/);
});

/* ── Gotaku, Anime Nexus and the playlist proxy ─────────────────── */

import {
  parseGotakuEmbed,
  parseGotakuSearch,
  parseGotakuTitle,
  parseNexusCatalog,
  parseNexusSeries,
  parseNexusStream,
  proxyPlaylistUrl,
} from '../api/stream.js';
import { rewritePlaylist } from '../api/hls.js';

const gotakuBrowse = `<html><body><div class="grid">
  <a href="/title/gsrswx"><img src="/x.jpg" alt=""></a>
  <a href="/title/gsrswx"><h3>ONE PIECE</h3></a>
  <a href="/title/1052i5"><h3>ONE PIECE (Uncropped)</h3></a>
  <a href="/title/bidu5m"><h3>One Piece Film: Strong World</h3></a>
</div></body></html>`;

const gotakuTitlePage = `<html><script>self.__next_f.push([1,"{\\"anilist_id\\":21,\\"name\\":\\"ONE PIECE\\"}"])</script>
<iframe src="/embed/abc123"></iframe></html>`;

const gotakuEmbedPage = `<html><video><source src="https://cdn.gotakuplay.nl/e/21/master.m3u8" type="application/x-mpegurl"></video></html>`;

test('Gotaku search keeps named cards only, and ignores image-only links', () => {
  const items = parseGotakuSearch(gotakuBrowse);
  assert.deepEqual(items.map((item) => item.slug), ['gsrswx', '1052i5', 'bidu5m']);
  assert.equal(items[0].title, 'ONE PIECE');
  assert.equal(pickBestMatch(items, ['One Piece'])?.slug, 'gsrswx');
});

test('Gotaku title pages expose the AniList id, embed id and name', () => {
  const info = parseGotakuTitle(gotakuTitlePage);
  assert.equal(info.anilistId, 21);
  assert.equal(info.embedId, 'abc123');
  assert.equal(info.title, 'ONE PIECE');
  assert.equal(parseGotakuEmbed(gotakuEmbedPage), 'https://cdn.gotakuplay.nl/e/21/master.m3u8');
  assert.equal(parseGotakuEmbed('<html>no source</html>'), null);
});

test('Anime Nexus catalogue, series and stream payloads are read', () => {
  assert.deepEqual(parseNexusCatalog({ data: [{ id: 7, slug: 'fool-night', name: 'Fool Night' }] }), [
    { id: '7', slug: 'fool-night', title: 'Fool Night' },
  ]);
  assert.deepEqual(parseNexusSeries({ data: [{ id: 99, number: 3 }] }), [{ id: '99', number: 3 }]);
  const stream = parseNexusStream({
    data: {
      hls: 'https://cdn.anime.nexus/hls/99/master.m3u8',
      subtitles: [{ src: 'https://cdn.anime.nexus/subs/99.vtt', srcLang: 'English', label: 'English' }],
      video_meta: { audio_languages: ['japanese'] },
    },
  });
  assert.equal(stream.url, 'https://cdn.anime.nexus/hls/99/master.m3u8');
  assert.equal(stream.subtitles[0].label, 'English');
  assert.equal(stream.dubbed, false);
  assert.equal(parseNexusStream({ data: { hls: 'not-a-stream' } }), null);
});

test('the playlist proxy rewrites segments, keys and variant playlists', () => {
  const playlist = [
    '#EXTM3U',
    '#EXT-X-KEY:METHOD=AES-128,URI="key.bin"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s",URI="subs/en.m3u8"',
    'low/index.m3u8',
    'seg/0001.ts',
    'https://cdn.gotakuplay.nl/abs/0002.ts',
  ].join('\n');
  const out = rewritePlaylist(playlist, 'https://cdn.gotakuplay.nl/e/21/master.m3u8', 'https://gotaku.to/');

  assert.ok(out.startsWith('#EXTM3U'));
  // Relative URIs resolve against the playlist, and every one goes through us.
  assert.ok(!/^low\/index\.m3u8$/m.test(out), 'relative variant playlists are rewritten');
  assert.match(out, /\/api\/hls\?u=https%3A%2F%2Fcdn\.gotakuplay\.nl%2Fe%2F21%2Flow%2Findex\.m3u8/);
  assert.match(out, /u=https%3A%2F%2Fcdn\.gotakuplay\.nl%2Fe%2F21%2Fseg%2F0001\.ts/);
  assert.match(out, /u=https%3A%2F%2Fcdn\.gotakuplay\.nl%2Fabs%2F0002\.ts/);
  assert.match(out, /URI="\/api\/hls\?u=https%3A%2F%2Fcdn\.gotakuplay\.nl%2Fe%2F21%2Fkey\.bin/);
  assert.match(out, /r=https%3A%2F%2Fgotaku\.to%2F/);
});

test('a referer-locked source is returned through the proxy, a free one is not', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });

  // Gotaku: search → title → embed, each serving the page shape we parse.
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    if (url.pathname === '/browse') return html(gotakuBrowse);
    if (url.pathname === '/title/gsrswx') return html(gotakuTitlePage);
    if (url.pathname === '/embed/abc123') return html(gotakuEmbedPage);
    return refuse(`unexpected ${url.pathname}`);
  };
  const res = makeRes();
  await handler({ url: '/?titles=One+Piece&ep=1&provider=gotaku&anilist=21', headers: { host: 'anime.test' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.provider, 'gotaku');
  assert.equal(res.payload.proxied, true);
  assert.equal(res.payload.direct, 'https://cdn.gotakuplay.nl/e/21/master.m3u8');
  assert.equal(
    res.payload.url,
    proxyPlaylistUrl('https://anime.test', 'https://cdn.gotakuplay.nl/e/21/master.m3u8', 'https://gotaku.to/'),
  );

  // AniZone needs no referer, so it stays direct.
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    if (url.pathname === '/anime') return html(searchPage);
    return html(episodePage);
  };
  const direct = makeRes();
  await handler({ url: '/?titles=Fool+Night&ep=1&provider=anizone', headers: { host: 'anime.test' } }, direct);
  assert.equal(direct.payload.proxied, false);
  assert.equal(direct.payload.url, 'https://suzaku.xin-cdn.xyz/c118c828/master.m3u8');
});

test("Gotaku's AniList id guard rejects the wrong season", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (raw) => {
    const url = new URL(raw);
    if (url.pathname === '/browse') return html(gotakuBrowse);
    return html(gotakuTitlePage); // declares anilist 21
  };
  const res = makeRes();
  await handler({ url: '/?titles=One+Piece&ep=1&provider=gotaku&anilist=999', headers: { host: 'anime.test' } }, res);
  assert.equal(res.statusCode, 502);
  assert.ok(res.payload.tried.some((entry) => entry.reason === 'anilist-mismatch'));
});

test('the provider list is validated instead of trusted', async () => {
  const res = makeRes();
  await handler({ url: '/?titles=Fool+Night&ep=1&provider=../etc', headers: { host: 'anime.test' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.payload.error, /Unknown provider/);
});
