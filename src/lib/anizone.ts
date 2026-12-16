// Client side of Server 3. The browser only ever talks to our own endpoints
// (`/api/stream`, plus `/api/hls` for referer-locked manifests), which resolve
// the title server-side — see api/stream.js.

export type ExtraProvider = "auto" | "anizone" | "paradise" | "gotaku" | "nexus";

export const EXTRA_PROVIDERS: { value: ExtraProvider; label: string }[] = [
  { value: "auto", label: "Auto (try all)" },
  { value: "anizone", label: "AniZone" },
  { value: "gotaku", label: "Gotaku" },
  { value: "nexus", label: "Anime Nexus" },
  { value: "paradise", label: "AnimeParadise" },
];

export interface ExtraSubtitle {
  url: string;
  lang: string;
  label: string;
}

export interface ExtraStream {
  provider: string;
  label: string;
  url: string;
  title: string | null;
  chapters: string | null;
  subtitles: ExtraSubtitle[];
  dubbed: boolean;
}

function baseUrl(): string {
  return ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || "/").replace(/\/$/, "");
}

function endpoint(): string {
  return `${baseUrl()}/api/stream`;
}

/** Only https URLs are accepted, so a bad upstream cannot downgrade the page. */
export function validatedStreamUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(value.trim(), "https://placeholder.invalid");
  } catch {
    return null;
  }
  // Same-origin /api/hls links arrive absolute from the resolver; relative ones
  // resolve against the placeholder and are rejected.
  if (parsed.protocol !== "https:") return null;
  if (parsed.hostname === "placeholder.invalid") return null;
  return value.trim();
}

export function parseSubtitles(value: unknown): ExtraSubtitle[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((track): track is { url: string; lang?: unknown; label?: unknown } =>
      Boolean(track) && typeof track === "object" && typeof (track as { url?: unknown }).url === "string",
    )
    .map((track) => ({
      url: track.url,
      lang: typeof track.lang === "string" ? track.lang : "en",
      label: typeof track.label === "string" ? track.label : "Subtitles",
    }))
    .slice(0, 12);
}

export async function resolveExtraStream({
  titles,
  episode,
  provider = "auto",
  track = "sub",
  anilistId = null,
  signal,
}: {
  titles: string[];
  episode: number;
  provider?: ExtraProvider;
  track?: "sub" | "dub";
  anilistId?: number | null;
  signal?: AbortSignal;
}): Promise<ExtraStream> {
  const unique = [...new Set(titles.map((title) => title.trim()).filter(Boolean))].slice(0, 3);
  if (!unique.length) throw new Error("This title has no name to search by");

  const params = new URLSearchParams({
    ep: String(episode),
    provider,
    track,
    titles: unique.join("|"),
  });
  if (anilistId) params.set("anilist", String(anilistId));

  let response: Response;
  try {
    response = await fetch(`${endpoint()}?${params.toString()}`, { signal, headers: { Accept: "application/json" } });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Could not reach Server 5, please try again");
  }

  const data = (await response.json().catch(() => null)) as
    | {
        ok?: boolean;
        url?: unknown;
        provider?: unknown;
        label?: unknown;
        title?: unknown;
        chapters?: unknown;
        subtitles?: unknown;
        dubbed?: unknown;
        error?: unknown;
      }
    | null;

  if (!response.ok || !data?.ok) {
    const reason = typeof data?.error === "string" ? data.error : `Server 5 returned HTTP ${response.status}`;
    throw new Error(reason);
  }

  const streamUrl = validatedStreamUrl(data.url);
  if (!streamUrl) throw new Error("Server 5 returned an unusable stream link");

  return {
    provider: typeof data.provider === "string" ? data.provider : "unknown",
    label: typeof data.label === "string" ? data.label : "Server 3",
    url: streamUrl,
    title: typeof data.title === "string" ? data.title : null,
    chapters: typeof data.chapters === "string" ? data.chapters : null,
    subtitles: parseSubtitles(data.subtitles),
    dubbed: Boolean(data.dubbed),
  };
}
