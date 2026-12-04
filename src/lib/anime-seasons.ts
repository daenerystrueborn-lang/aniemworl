export interface SeasonMedia {
  id: number;
  title: string;
  format: string;
  year: number | null;
  startDate: string;
  relations: { id: number; relationType: string; type: string }[];
}

const SEASON_FORMATS = new Set(["TV", "TV_SHORT", "ONA"]);

// Only follow the main continuity, never adaptations, recaps or side stories.
export async function collectSeasonChain(
  id: number,
  load: (ids: number[]) => Promise<SeasonMedia[]>,
): Promise<SeasonMedia[]> {
  const media = new Map<number, SeasonMedia>();
  const requested = new Set<number>();
  let pending = [id];
  while (pending.length) {
    const batch = [...new Set(pending)].filter(value => !requested.has(value));
    if (!batch.length) break;
    if (requested.size + batch.length > 100) throw new Error("Season chain is too large");
    batch.forEach(value => requested.add(value));
    const results = await load(batch);
    if (batch.some(value => !results.some(item => item.id === value))) {
      throw new Error("Could not load the complete season list");
    }
    pending = [];
    for (const item of results) {
      media.set(item.id, item);
      for (const rel of item.relations) {
        if (rel.type === "ANIME" && ["PREQUEL", "SEQUEL"].includes(rel.relationType) && !requested.has(rel.id)) {
          pending.push(rel.id);
        }
      }
    }
  }

  // Order by continuity, with release date as a tie-breaker for branches.
  const next = new Map<number, Set<number>>();
  const incoming = new Map([...media.keys()].map(value => [value, 0]));
  for (const item of media.values()) {
    for (const rel of item.relations) {
      if (!media.has(rel.id) || !["PREQUEL", "SEQUEL"].includes(rel.relationType)) continue;
      const [from, to] = rel.relationType === "PREQUEL" ? [rel.id, item.id] : [item.id, rel.id];
      const edges = next.get(from) ?? new Set<number>();
      if (!edges.has(to)) incoming.set(to, incoming.get(to)! + 1);
      edges.add(to);
      next.set(from, edges);
    }
  }
  const ordered: SeasonMedia[] = [];
  const remaining = new Map(media);
  while (remaining.size) {
    const ready = [...remaining.values()].filter(item => incoming.get(item.id) === 0);
    // Defensive fallback for malformed/cyclic upstream relations.
    const candidates = ready.length ? ready : [...remaining.values()];
    candidates.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id - b.id);
    const item = candidates[0];
    ordered.push(item);
    remaining.delete(item.id);
    for (const target of next.get(item.id) ?? []) incoming.set(target, incoming.get(target)! - 1);
  }
  return ordered.filter(item => SEASON_FORMATS.has(item.format));
}

export function labelSeasons(items: SeasonMedia[]) {
  let season = 0;
  return items.map(item => {
    const part = item.title.match(/\b(?:part|cour)\s*(\d+)\b/i)?.[1];
    const explicitSeason = item.title.match(/\b(?:season\s*(\d+)|(\d+)(?:st|nd|rd|th)\s+season)\b/i);
    if (explicitSeason) season = Number(explicitSeason[1] || explicitSeason[2]);
    else if (!part || Number(part) <= 1 || season === 0) season++;
    return {
      ...item,
      label: `Season ${season}${part ? ` · Part ${part}` : ""} — ${item.title}${item.year ? ` (${item.year})` : ""}`,
    };
  });
}
