// Third-party embed player used for movies and TV episodes.
const EMBED_BASE = "https://proxy.garageband.rocks/embed";

export function movieEmbedUrl(imdbId: string): string {
  return `${EMBED_BASE}/movie/${imdbId}`;
}

export function tvEmbedUrl(imdbId: string, season: number, episode: number): string {
  return `${EMBED_BASE}/tv/${imdbId}/${season}/${episode}`;
}
