import { Loader2, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ShieldedEmbed from "@/components/ShieldedEmbed";
import {
  buildVidPlusUrl,
  buildVidSrcUrl,
  findVidSrcTarget,
  VIDPLUS_HOSTS,
  VIDSRC_HOSTS,
  type VidSrcTarget,
} from "@/lib/vidsrc";

// Server 1: hosted players. Nothing here depends on a scraper of ours, so the
// only failure mode is "this title has no entry", which falls through to the
// next server instead of showing a dead frame.
//
//   VidSrc  — TMDB id, movies + TV + anime (needs a lookup)
//   VidPlus — AniList id, anime only, so no lookup at all
type Source = "vidsrc" | "vidplus";

const SOURCES: { value: Source; label: string }[] = [
  { value: "vidsrc", label: "VidSrc" },
  { value: "vidplus", label: "VidPlus (anime, by AniList id)" },
];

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
  const [source, setSource] = useState<Source>("vidsrc");
  const [target, setTarget] = useState<VidSrcTarget | null>(null);
  const [hosts, setHosts] = useState<string[]>([...VIDSRC_HOSTS]);
  const [host, setHost] = useState<string>(VIDSRC_HOSTS[0]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const titlesKey = titles.join("|");
  const canUseVidPlus = mediaType === "tv" && !!anilistId;

  useEffect(() => {
    if (source === "vidplus" && !canUseVidPlus) setSource("vidsrc");
  }, [source, canUseVidPlus]);

  useEffect(() => setHosts(source === "vidplus" ? [...VIDPLUS_HOSTS] : [...VIDSRC_HOSTS]), [source]);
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
    if (source === "vidplus") {
      if (!anilistId) {
        fail("This episode has no AniList id for VidPlus");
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
        // VidSrc has no TMDB entry for this title, but VidPlus can still play it
        // because it keys off the AniList id we already have.
        if (canUseVidPlus && !settled) {
          settled = true;
          setSource("vidplus");
          return;
        }
        fail(error instanceof Error ? error.message : "Could not set up Server 1");
      });

    return () => controller.abort();
  }, [animeId, episodeNumber, titlesKey, mediaType, attempt, source, anilistId, canUseVidPlus]);

  const src =
    status === "ready"
      ? source === "vidplus" && anilistId
        ? buildVidPlusUrl(host, anilistId, episodeNumber, track === "dub")
        : target
          ? buildVidSrcUrl(host, target)
          : ""
      : "";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label htmlFor="embed-source" className="text-muted-foreground">
          Source
        </label>
        <select
          id="embed-source"
          value={source}
          onChange={(event) => setSource(event.target.value as Source)}
          className="bg-card border border-border rounded-lg px-3 py-2 text-foreground"
        >
          {SOURCES.filter((option) => option.value !== "vidplus" || canUseVidPlus).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <label htmlFor="embed-mirror" className="text-muted-foreground">
          Mirror
        </label>
        <select
          id="embed-mirror"
          value={host}
          onChange={(event) => setHost(event.target.value)}
          className="bg-card border border-border rounded-lg px-3 py-2 text-foreground"
        >
          {hosts.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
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
          title={`Server 1 · ${source === "vidplus" ? "VidPlus" : "VidSrc"} · episode ${episodeNumber}`}
          frameKey={`embed-${source}-${host}-${target?.tmdbId ?? anilistId}-${target?.season ?? "picker"}-${episodeNumber}-${track}`}
          note={
            source === "vidplus"
              ? "VidPlus keys off the AniList id, so no lookup was needed. If the frame stays blank, switch Source or Mirror."
              : "Server 1 plays through a hosted player, which keeps its own subtitles and next-episode handling."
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
