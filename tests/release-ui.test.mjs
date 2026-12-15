import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

// Compile the actual TSX components for SSR assertions, without a browser or network.
const directory = await mkdtemp(path.resolve('node_modules/.release-ui-'));
after(() => rm(directory, { recursive: true, force: true }));
const outfile = path.join(directory, 'components.mjs');
await build({
  stdin: {
    contents: `
      import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
      import { Router, Route } from 'wouter';
      import WatchPage from './src/pages/watch';
      import WikiDetailPage from './src/pages/wiki-detail';
      import HomePage from './src/pages/home';
      import { AuthProvider } from './src/lib/auth-context';
      import MoviePlayback from './src/components/MoviePlayback';
      import MovieDetail from './src/pages/movie-detail';
      import AnticipatedReleases from './src/components/AnticipatedReleases';
      export function render(component, cached = [], route = '/watch/1', props = {}) {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
        for (const [key, data] of cached) client.setQueryData(key, data);
        const Component = { watch: WatchPage, playback: MoviePlayback, movie: MovieDetail, upcoming: AnticipatedReleases, wiki: WikiDetailPage, home: HomePage }[component];
        const content = ['wiki', 'watch'].includes(component) ? React.createElement(AuthProvider, null, React.createElement(Component, props)) : React.createElement(Component, props);
        const routePath = component === 'movie' ? '/movies/:id' : component === 'wiki' ? '/wiki/:id' : component === 'home' ? '/home' : '/watch/:id';
        const html = renderToStaticMarkup(
          React.createElement(QueryClientProvider, { client },
            React.createElement(Router, { ssrPath: route },
              React.createElement(Route, { path: routePath }, content))));
        const queries = client.getQueryCache().getAll().map(q => ({ key: q.queryKey, enabled: q.options.enabled }));
        client.clear();
        return { html, queries };
      }
    `,
    resolveDir: process.cwd(), loader: 'tsx',
  },
  outfile, bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic',
  define: { 'import.meta.env': JSON.stringify({ BASE_URL: '/', VITE_API_URL: '' }) },
});
const { render } = await import(pathToFileURL(outfile).href);

const unreleased = {
  id: 1, title: { display: 'Upcoming anime', english: 'Upcoming anime' },
  status: 'NOT_YET_RELEASED', startDate: { year: 2099, month: null, day: null },
  episodes: 12, year: 2099, relations: [],
};

test('direct unreleased anime watch URL renders no player and disables episode/provider lookups', () => {
  const { html, queries } = render('watch', [[['wiki-detail', '1'], unreleased]]);
  assert.match(html, /Not available to watch yet/);
  assert.match(html, /2099/);
  assert.match(html, /href="\/wiki\/1"/);
  assert.doesNotMatch(html, /<(?:iframe|video)\b|Download episode|Server 1/);
  const playbackQueries = queries.filter(q => q.key[0] !== 'wiki-detail');
  assert.ok(playbackQueries.length >= 3);
  assert.ok(playbackQueries.every(q => q.enabled === false));
});

test('unreleased movie selections render a release notice rather than an iframe', () => {
  const { html } = render('playback', [[['movie-release', 'tt123'], {
    status: 'Post Production', releaseDate: '2099-12-01', imdbId: 'tt123',
  }]], '/watch/1', { imdbId: 'tt123', title: 'Upcoming movie' });
  assert.match(html, /Not available to watch yet/);
  assert.doesNotMatch(html, /<iframe\b|proxy\.garageband/);
});

test('movie player stays unmounted while verification is pending', () => {
  const { html } = render('playback', [], '/watch/1', { imdbId: 'tt123', title: 'Unknown release' });
  assert.match(html, /Checking official release/);
  assert.doesNotMatch(html, /<iframe\b/);
});

test('released movie selections can mount the verified player', () => {
  const { html } = render('playback', [[['movie-release', 'tt123'], {
    status: 'Released', releaseDate: '2020-01-01', imdbId: 'tt123',
  }]], '/watch/1', { imdbId: 'tt123', title: 'Released movie' });
  assert.match(html, /<iframe\b/);
  assert.match(html, /embed\/movie\/tt123/);
});

test('direct upcoming movie detail URL has release info but no watch button or player', () => {
  const { html } = render('movie', [[['movie-detail', '12'], {
    id: 12, title: 'Anticipated movie', status: 'Post Production',
    releaseDate: '2099-12-01', imdbId: 'tt123', description: 'Synopsis',
  }]], '/movies/12');
  assert.match(html, /Anticipated movie/);
  assert.match(html, /2099/);
  assert.match(html, /Not available to watch yet/);
  assert.doesNotMatch(html, /Watch movie|<iframe\b/);
});

for (const type of ['anime', 'movies']) {
  test(`upcoming ${type} cards link to details, show release info and no play affordance`, () => {
    const href = type === 'anime' ? '/wiki/1' : '/movies/12';
    const { html } = render('upcoming', [[['anticipated', type], [{ id: 1, title: 'Coming title', poster: '', release: '2099', href }]]], '/watch/1', { type });
    assert.match(html, /Most Anticipated/);
    assert.match(html, /Coming soon/);
    assert.match(html, /2099/);
    assert.ok(html.includes(`href="${href}"`));
    assert.doesNotMatch(html, /href="\/watch\/|Watch Now|<iframe\b/);
  });
}


const detail = {
  id: 1, title: { display: 'Example manhwa', english: 'Example manhwa' },
  cover: '', banner: '', description: 'An API-provided manhwa synopsis.', genres: ['Action'], tags: [],
  score: null, meanScore: null, popularity: 0, favourites: 0, format: 'MANGA', status: 'RELEASING',
  episodes: null, duration: null, chapters: 100, volumes: null, year: 2020, startDate: null,
  season: null, source: null, studios: [], relations: [], trailer: null, nextAiring: null,
  characters: [{ id: 10, name: 'API Character', image: '', role: 'MAIN', voiceActor: null }],
};

for (const format of ['MANGA', 'NOVEL', 'ONE_SHOT']) {
  test(`${format} details are information-only and retain API synopsis and characters`, () => {
    const { html } = render('wiki', [[['wiki-detail', '1'], { ...detail, format }]], '/wiki/1');
    assert.match(html, /An API-provided manhwa synopsis/);
    assert.match(html, /Characters/);
    assert.match(html, /API Character/);
    assert.match(html, /Publishing/);
    assert.match(html, /https:\/\/anilist\.co\/manga\/1/);
    assert.doesNotMatch(html, /Read Now|Download|Watch Now|href="\/downloads|href="\/watch\//);
  });
}

test('missing manhwa metadata has explicit empty states', () => {
  const { html } = render('wiki', [[['wiki-detail', '1'], { ...detail, description: '', characters: [] }]], '/wiki/1');
  assert.match(html, /No description is available from AniList yet/);
  assert.match(html, /No character information is available from AniList yet/);
});

test('released anime detail keeps its watch action', () => {
  const { html } = render('wiki', [[['wiki-detail', '1'], { ...detail, format: 'TV', status: 'FINISHED' }]], '/wiki/1');
  assert.match(html, /Watch Now/);
  assert.match(html, /href="\/watch\/1"/);
  assert.match(html, /https:\/\/anilist\.co\/anime\/1/);
});

test('home category tabs clearly distinguish Anime and Anime Movies', () => {
  const { html } = render('home', [], '/home');
  assert.match(html, /<button\b[^>]*>Anime<\/button>/);
  assert.match(html, /<button\b[^>]*>Anime Movies<\/button>/);
  assert.doesNotMatch(html, /<button\b[^>]*>(?:Manhwa|Novels)<\/button>/);
});
