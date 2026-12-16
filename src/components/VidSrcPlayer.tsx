import { Loader2, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ShieldedEmbed from "@/components/ShieldedEmbed";
import { buildVidSrcUrl, findVidSrcTarget, VIDSRC_HOSTS, type VidSrcTarget } from "@/lib/vidsrc";

// Server 1: VidSrc is a hosted player keyed by TMDB id, so playback does not
// depend on any scraper of ours. The only failure mode is "no TMDB match",
// which falls through to the next server instead of showing a dead frame.
export default function VidSrcPlayer({
  animeId,
  titles,
  episodeNumber,
  mediaType,
  onFailure,
}: {
  animeId: string;
  titles: string[];
  episodeNumber: number;
  mediaType: "movie" | "tv";
  onFailure: (message: string) => void;
}) {
  const failure = useRef(onFailure);
  failure.current = onFailure;
  const [target, setTarget] = useState<VidSrcTarget | null>(null);
  const [host, setHost] = useState<string>(VIDSRC_HOSTS[0]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const titlesKey = titles.join("|");

  useEffect(() => {
    const controller = new AbortController();
    let settled = false;
    setStatus("loading");
    setMessage("");
    setTarget(null);

    const fail = (reason: string) => {
      if (settled || controller.signal.aborted) return;
      settled = true;
      setStatus("error");
      setMessage(reason);
      failure.current(reason);
    };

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
        // No TMDB match is the one thing VidSrc cannot fix, so hand the episode
        // to the next server instead of leaving a dead panel on screen.
        fail(error instanceof Error ? error.message : "Could not set up VidSrc");
      });

    return () => controller.abort();
  }, [animeId, episodeNumber, titlesKey, mediaType, attempt]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label htmlFor="vidsrc-mirror" className="text-muted-foreground">
          Mirror
        </label>
        <select
          id="vidsrc-mirror"
          value={host}
          onChange={(event) => setHost(event.target.value)}
          className="bg-card border border-border rounded-lg px-3 py-2 text-foreground"
        >
          {VIDSRC_HOSTS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        {target && <span className="text-muted-foreground">VidSrc · {target.title}</span>}
      </div>

      {status === "loading" && (
        <div className="aspect-video grid place-items-center rounded-xl border border-border bg-card">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Matching this title on VidSrc…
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
              <RotateCcw className="w-3 h-3" /> Try VidSrc again
            </button>
          </div>
        </div>
      )}

      {status === "ready" && target && (
        <ShieldedEmbed
          src={buildVidSrcUrl(host, target)}
          title={`VidSrc · ${target.title}${target.season ? ` S${target.season}E${target.episode}` : ""}`}
          frameKey={`vidsrc-${host}-${target.tmdbId}-${target.season ?? "picker"}-${target.episode ?? 0}`}
          note="Server 1 plays through VidSrc, which keeps its own subtitles and next-episode handling."
          onFailed={() => failure.current("VidSrc could not load this episode")}
          fallback={
            <button type="button" onClick={() => setAttempt((value) => value + 1)} className="text-xs underline">
              Reload VidSrc
            </button>
          }
        />
      )}
    </div>
  );
}
