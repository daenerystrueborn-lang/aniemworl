// Rankings helpers: collapse AniList season entries into one row per show.
//
// AniList stores every season, part and movie as its own Media entry, so a
// raw SCORE_DESC query returns e.g. "Gintama", "Gintama Season 3" and the
// "Gintama: THE VERY FINAL" movie as separate rows. Rankings show one clean
// row per anime instead: entries are grouped by the root of their relation
// chain (prequel/parent) and named after that root.

/** Trailing season markers, stripped repeatedly until the bare name remains. */
const SEASON_MARKERS = [
  // "THE VERY FINAL", "The Final Season", "The Final Chapters", "The Final"
  /(?:the\s+)?(?:very\s+)?final(?:\s+(?:season|chapters?|episodes?|act|part))?\s*$/i,
  // "Season 3", "Season 3 Part 2"
  /season\s+\d+(?:\s+part\s+\d+)?\s*$/i,
  // "2nd Season"
  /\d+(?:st|nd|rd|th)\s+season\s*$/i,
  // "Part 2", "Cour 2"
  /(?:part|cour)\s+\d+\s*$/i,
  // "Second Stage", "Final Stage"
  /(?:first|second|third|fourth|fifth|final)\s+stage\s*$/i,
];

/** Drop separators and quote marks left at the end of a name. */
function tidy(value: string): string {
  return value
    .replace(/[\s\-–—:/]+$/u, "")
    .replace(/['’"”°]+$/u, "")
    .trim();
}

/**
 * Strip trailing season/part markers so only the anime name remains.
 * Only trailing markers are removed — titles that merely contain those
 * words elsewhere are left untouched.
 */
export function baseTitle(title: string): string {
  const original = (title || "").trim();
  let t = original;
  if (!t) return t;

  let changed = true;
  while (changed) {
    changed = false;
    for (const marker of SEASON_MARKERS) {
      const next = t.replace(
        new RegExp(`\\s*[-–—:]*\\s*${marker.source}`, "i"),
        "",
      );
      if (next !== t) {
        t = next;
        changed = true;
      }
    }
    if (changed) t = tidy(t);
  }

  return tidy(t) || original;
}

/** Normalised key used to group entries of the same show. */
export function rankingKey(title: string): string {
  return baseTitle(title)
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, "");
}

/**
 * Collapse title duplicates, keeping the best-ranked (first) entry per show.
 * The kept entry's title is rewritten to the clean anime name. Input order is
 * preserved (callers pass results already sorted).
 */
export function dedupeRankings<T extends { title: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = rankingKey(item.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({ ...item, title: baseTitle(item.title) });
  }
  return result;
}

/** Formats that belong in "Anime Movies", not the series rankings. */
export function isMovieFormat(format: string): boolean {
  return format === "MOVIE" || format === "MUSIC";
}

// ── Franchise graph ──────────────────────────────────────────────
// Relations that point back toward the first entry of a show. Sequels,
// side stories and adaptations are ignored.
const ROOT_RELATIONS = new Set(["PREQUEL", "PARENT"]);

const MAX_CHAIN_DEPTH = 24;

export interface FranchiseNode {
  /** Preferred display title (english → romaji → native). */
  title: string;
  /** Ids of earlier entries in the same show (prequel / parent). */
  links: number[];
  /** True once this node's own relations have been loaded. */
  expanded: boolean;
}

export type FranchiseGraph = Map<number, FranchiseNode>;

interface RawTitle {
  english?: string | null;
  romaji?: string | null;
  native?: string | null;
}

interface RawRelationEdge {
  relationType?: string | null;
  node?: {
    id: number;
    type?: string | null;
    title?: RawTitle | null;
  } | null;
}

export type RawGraphMedia = {
  id: number;
  format?: string | null;
  title?: RawTitle | null;
  relations?: { edges?: (RawRelationEdge | null)[] | null } | null;
};

export function createFranchiseGraph(): FranchiseGraph {
  return new Map();
}

function preferredTitle(title?: RawTitle | null): string {
  return title?.english || title?.romaji || title?.native || "";
}

/** Remember entries whose relations have not been loaded yet. */
export function addPlaceholders(
  graph: FranchiseGraph,
  items: { id: number; title: string }[],
): void {
  for (const item of items) {
    if (!graph.has(item.id)) {
      graph.set(item.id, { title: item.title || "", links: [], expanded: false });
    }
  }
}

/**
 * Record media and their prequel/parent links. Media that only appear as
 * somebody's link are stored as placeholders until their own relations are
 * loaded.
 */
export function addMediaToGraph(
  graph: FranchiseGraph,
  media: (RawGraphMedia | null | undefined)[],
): void {
  for (const item of media) {
    if (!item || typeof item.id !== "number") continue;
    const links: number[] = [];
    for (const edge of item.relations?.edges ?? []) {
      const node = edge?.node;
      if (!node || typeof node.id !== "number") continue;
      if (node.type && node.type !== "ANIME") continue;
      if (!graph.has(node.id)) {
        graph.set(node.id, {
          title: preferredTitle(node.title),
          links: [],
          expanded: false,
        });
      }
      if (edge.relationType && ROOT_RELATIONS.has(edge.relationType)) {
        links.push(node.id);
      }
    }
    graph.set(item.id, {
      title: preferredTitle(item.title) || graph.get(item.id)?.title || "",
      links: [...new Set(links)],
      expanded: true,
    });
  }
}

/** Seeds and linked entries whose relations are still missing. */
export function unexpandedIds(
  graph: FranchiseGraph,
  seeds: number[],
): number[] {
  const pending = new Set<number>();
  for (const id of seeds) {
    if (!graph.get(id)?.expanded) pending.add(id);
  }
  for (const node of graph.values()) {
    for (const link of node.links) {
      if (!graph.get(link)?.expanded) pending.add(link);
    }
  }
  return [...pending];
}

export interface FranchiseRoot {
  /** The first entry of the show, or the deepest entry reached so far. */
  id: number;
  /** True when the chain was followed all the way to the first entry. */
  complete: boolean;
  /** True when at least the starting entry's relations are known. */
  known: boolean;
}

/**
 * Walk prequel/parent links back to the first entry of the show. A chain
 * that stops early (relations missing, cycle, or too deep) reports the
 * deepest entry reached and `complete: false`.
 */
export function franchiseRoot(
  graph: FranchiseGraph,
  id: number,
): FranchiseRoot {
  if (!graph.get(id)?.expanded) return { id, complete: false, known: false };

  let current = id;
  const visited = new Set<number>([current]);
  for (let depth = 0; depth < MAX_CHAIN_DEPTH; depth++) {
    const node = graph.get(current)!;
    const next = node.links.find((link) => !visited.has(link));
    if (next === undefined) {
      // Links that all point back along the chain are a cycle, not a root.
      return { id: current, complete: node.links.length === 0, known: true };
    }
    visited.add(next);
    if (!graph.get(next)?.expanded) {
      return { id: current, complete: false, known: true };
    }
    current = next;
  }
  return { id: current, complete: false, known: true };
}

const wordKey = (value: string): string =>
  value.toLowerCase().replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "");

/**
 * The words both names start with, e.g. "Detective Conan Movie 26: …" and
 * "Detective Conan Movie 21: …" share "Detective Conan Movie". A single
 * short word ("The", "Fate/") is too weak to name a show.
 */
function sharedPrefix(a: string, b: string): string {
  const left = a.split(/\s+/);
  const right = b.split(/\s+/);
  const shared: string[] = [];
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const key = wordKey(left[i]);
    if (!key || key !== wordKey(right[i])) break;
    shared.push(left[i]);
  }
  if (shared.length === 0) return "";
  if (shared.length === 1 && wordKey(shared[0]).length < 4) return "";
  return shared
    .join(" ")
    .replace(/[\s\-–—:/]+$/u, "")
    .replace(/\s+(?:the\s+)?(?:movie|film)$/i, "")
    .trim();
}

/**
 * Name an entry after its franchise root. The root's name is used when the
 * entry's own name starts with it ("Gintama Season 3" → "Gintama"); when it
 * does not, the part both names share is used ("Demon Slayer: Mugen Train" +
 * "Demon Slayer: Kimetsu no Yaiba" → "Demon Slayer"). Names that share
 * nothing keep their own cleaned title.
 */
function displayName(title: string, reference: string): string {
  const own = baseTitle(title);
  if (!reference) return own;
  const ref = baseTitle(reference);
  const refKey = rankingKey(ref);
  if (refKey && rankingKey(own).startsWith(refKey)) return ref;
  return baseTitle(sharedPrefix(own, ref)) || own;
}

/**
 * Collapse entries to one row per show using the relation graph, falling back
 * to title matching when relations are unknown. The kept entry is the
 * best-ranked one (input order) and is shown under the show's root name.
 */
export function collapseByFranchise<T extends { id: number; title: string }>(
  items: T[],
  graph: FranchiseGraph,
): T[] {
  const groups = new Map<string, T>();
  const order: string[] = [];
  for (const item of items) {
    const root = franchiseRoot(graph, item.id);
    const name = displayName(item.title, graph.get(root.id)?.title || "");
    const key = root.known ? `id:${root.id}` : `title:${rankingKey(name)}`;
    if (groups.has(key)) continue;
    groups.set(key, { ...item, title: name });
    order.push(key);
  }

  // Different chains can still end up with the same name; keep one of each.
  const seen = new Set<string>();
  const result: T[] = [];
  for (const key of order) {
    const entry = groups.get(key)!;
    const nameKey = rankingKey(entry.title);
    if (!nameKey || seen.has(nameKey)) continue;
    seen.add(nameKey);
    result.push(entry);
  }
  return result;
}
