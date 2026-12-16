import { Loader2, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ShieldedEmbed from "@/components/ShieldedEmbed";
import {
  buildVidBoxUrl,
  buildVidPlusUrl,
  buildVidSrcUrl,
  findVidSrcTarget,
  VIDBOX_HOSTS,
  VIDPLUS_HOSTS,
  VIDSRC_HOSTS,
  type VidSrcTarget,
} from "@/lib/vidsrc";

// Server 1: hosted players. Nothing here depends on a scraper of ours, so the
// only failure mode is "this title has no entry", which falls through to the
// next server instead of showing a dead frame.
//
//   VidSrc  — TMDB id, movies + TV + anime (needs a lookup)
//   VidBox  — AniList id, anime only; the episode page itself, no lookup
//   VidPlus — AniList id, anime only; the bare player, no lookup
type Source = "vidsrc" | "vidbox" | "vidplus";

// Labels stay generic on purpose: the picker should read as "which server",
// not "which provider we happen to be proxying this month".
const SOURCES: { id: Source; label: string }[] = [
  { id: "vidbox", label: "Source 1 · anime" },
  { id: "vidsrc", label: "Source 2 · movies and TV" },
  { id: "vidplus", label: "Source 3 · anime, alternate" },
];

const HOSTS: Record<Source, readonly string[]> = {
  vidsrc: VIDSRC_HOSTS,
  vidbox: VIDBOX_HOSTS,
  vidplus: VIDPLUS_HOSTS,
};

export default function EmbedServerPlayer({
  animeId,
  titles,
  episodeNumber,
  mediaType,
  track,
  onFailure,
}: {
  animeId: string;
  titles: string[];
  episodeNumber: number;
  mediaType: "movie" | "tv";
  track: "sub" | "dub";
  onFailure: (message: string) => void;
}) {
  const failure = useRef(onFailure);
  failure.current = onFailure;
  const anilistId = Number(animeId) || null;
  const [source, setSource] = useState<Source>("vidbox");
  const [target, setTarget] = useState<VidSrcTarget | null>(null);
  const [hosts, setHosts] = useState<string[]>([...VIDSRC_HOSTS]);
  const [host, setHost] = useState<string>(VIDSRC_HOSTS[0]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const titlesKey = titles.join("|");
  // Both AniList sources are anime-only and need nothing but the id.
  const canUseAniListSource = mediaType === "tv" && !!anilistId;

  useEffect(() => {
    if (source !== "vidsrc" && !canUseAniListSource) setSource("vidsrc");
  }, [source, canUseAniListSource]);

  useEffect(() => setHosts([...HOSTS[source]]), [source]);
  useEffect(() => setHost(hosts[0]), [hosts]);

  useEffect(() => {
    const controller = new AbortController();
    let settled = false;
    setStatus("loading");
    setMessage("");

    const fail = (reason: string) => {
      if (settled || controller.signal.aborted) return;
      settled = true;
      setStatus("error");
      setMessage(reason);
      failure.current(reason);
    };

    // AniList-native: nothing to look up, so mount straight away.
    if (source !== "vidsrc") {
      if (!anilistId) {
        fail("This episode has no AniList id for this source");
        return () => controller.abort();
      }
      setTarget(null);
      setStatus("ready");
      return () => controller.abort();
    }

    findVidSrcTarget({
      titles: titlesKey.split("|").filter(Boolean),
      episode: episodeNumber,
      mediaType,
      signal: controller.signal,
    })
      .then((resolved) => {
        if (controller.signal.aborted || settled) return;
        setTarget(resolved);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        // VidSrc has no TMDB entry for this title, but the AniList sources can
        // still play it because they key off the id we already have.
        if (canUseAniListSource && !settled) {
          settled = true;
          setSource("vidbox");
          return;
        }
        fail(error instanceof Error ? error.message : "Could not set up Server 1");
      });

    return () => controller.abort();
  }, [animeId, episodeNumber, titlesKey, mediaType, attempt, source, anilistId, canUseAniListSource]);

  const src = (() => {
    if (status !== "ready") return "";
    if (source === "vidbox") return anilistId ? buildVidBoxUrl(host, anilistId, episodeNumber) : "";
    if (source === "vidplus") return anilistId ? buildVidPlusUrl(host, anilistId, episodeNumber, track === "dub") : "";
    return target ? buildVidSrcUrl(host, target) : "";
  })();

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label htmlFor="embed-source" className="text-muted-foreground">
          Source
        </label>
        <select
          id="embed-source"
          value={String(SOURCES.findIndex((option) => option.id === source) + 1)}
          onChange={(event) => setSource(SOURCES[Number(event.target.value) - 1].id)}
          className="bg-card border border-border rounded-lg px-3 py-2 text-foreground"
        >
          {SOURCES.map((option, index) => ({ option, index }))
            .filter(({ option }) => option.id === "vidsrc" || canUseAniListSource)
            .map(({ option, index }) => (
              <option key={option.id} value={String(index + 1)}>
                {option.label}
              </option>
            ))}
        </select>
        {hosts.length > 1 && (
          <>
            <label htmlFor="embed-mirror" className="text-muted-foreground">
              Mirror
            </label>
            <select
              id="embed-mirror"
              value={String(hosts.indexOf(host))}
              onChange={(event) => setHost(hosts[Number(event.target.value)])}
              className="bg-card border border-border rounded-lg px-3 py-2 text-foreground"
            >
              {hosts.map((name, index) => (
                <option key={name} value={String(index)}>
                  {`Mirror ${index + 1}`}
                </option>
              ))}
            </select>
          </>
        )}
        {target && <span className="text-muted-foreground">{target.title}</span>}
      </div>

      {status === "loading" && (
        <div className="aspect-video grid place-items-center rounded-xl border border-border bg-card">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Matching this title…
          </span>
        </div>
      )}

      {status === "error" && (
        <div className="aspect-video grid place-items-center rounded-xl border border-border bg-card px-6 text-center">
          <div className="space-y-2">
            <p role="alert" className="text-xs text-red-400">
              {message}
            </p>
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              className="text-xs underline inline-flex items-center gap-1 text-foreground"
            >
              <RotateCcw className="w-3 h-3" /> Try again
            </button>
          </div>
        </div>
      )}

      {status === "ready" && src && (
        <ShieldedEmbed
          src={src}
          title={`Server 1 · episode ${episodeNumber}`}
          frameKey={`embed-${source}-${host}-${target?.tmdbId ?? anilistId}-${target?.season ?? "picker"}-${episodeNumber}-${track}`}
          note={
            source === "vidsrc"
              ? "Server 1 plays through a hosted player, which keeps its own subtitles and next-episode handling."
              : "This source needs no title lookup — it brings its own episode list and Sub/Dub switch. If the frame stays blank, switch Source."
          }
          onFailed={() => failure.current("This mirror did not load the episode")}
          fallback={
            <button type="button" onClick={() => setAttempt((value) => value + 1)} className="text-xs underline">
              Reload the player
            </button>
          }
        />
      )}
    </div>
  );
}
