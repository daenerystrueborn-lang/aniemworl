// Client side of Server 3. The browser only ever talks to our own endpoint
// (`/api/stream`), which resolves the title server-side — see api/stream.js.

export type ExtraProvider = "auto" | "anizone" | "paradise";

export interface ExtraStream {
  provider: string;
  url: string;
  title: string | null;
  chapters: string | null;
}

function endpoint(): string {
  const base = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || "/").replace(/\/$/, "");
  return `${base}/api/stream`;
}

/** Only https HLS links are accepted, so a bad upstream cannot downgrade us. */
export function validatedStreamUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  return parsed.href;
}

export async function resolveExtraStream({
  titles,
  episode,
  provider = "auto",
  signal,
}: {
  titles: string[];
  episode: number;
  provider?: ExtraProvider;
  signal?: AbortSignal;
}): Promise<ExtraStream> {
  const unique = [...new Set(titles.map((title) => title.trim()).filter(Boolean))].slice(0, 3);
  if (!unique.length) throw new Error("This title has no name to search by");
  const url = `${endpoint()}?ep=${encodeURIComponent(String(episode))}&provider=${provider}&titles=${encodeURIComponent(unique.join("|"))}`;

  let response: Response;
  try {
    response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Could not reach Server 3, please try again");
  }

  const data = (await response.json().catch(() => null)) as
    | { ok?: boolean; url?: unknown; provider?: unknown; title?: unknown; chapters?: unknown; error?: unknown; tried?: unknown }
    | null;

  if (!response.ok || !data?.ok) {
    const reason = typeof data?.error === "string" ? data.error : `Server 3 returned HTTP ${response.status}`;
    throw new Error(reason.replace(/server 3/gi, "Server 3"));
  }

  const streamUrl = validatedStreamUrl(data.url);
  if (!streamUrl) throw new Error("Server 3 returned an unusable stream link");

  return {
    provider: typeof data.provider === "string" ? data.provider : "unknown",
    url: streamUrl,
    title: typeof data.title === "string" ? data.title : null,
    chapters: typeof data.chapters === "string" ? data.chapters : null,
  };
}
