import { Loader2, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EXTRA_PROVIDERS, resolveExtraStream, type ExtraProvider } from "@/lib/anizone";

// Server 5: plays a resolved HLS link directly in a native <video>, so there is
// no iframe, no ad script and nothing to click through. Each source can be
// picked by hand, or left on Auto to try them in order. Anything unexpected
// (no match, upstream blocked, manifest 4xx) falls back to Server 4, which
// always has a working embed.
export default function AniZonePlayer({
  animeId,
  episodeNumber,
  titles,
  track,
  onFailure,
}: {
  animeId: string;
  episodeNumber: number;
  titles: string[];
  track: "sub" | "dub";
  onFailure: (message: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const failure = useRef(onFailure);
  failure.current = onFailure;
  const [attempt, setAttempt] = useState(0);
  const [provider, setProvider] = useState<ExtraProvider>("auto");
  const [status, setStatus] = useState<"loading" | "playing" | "error">("loading");
  const [message, setMessage] = useState("");
  const [source, setSource] = useState("");
  const titlesKey = titles.join("|");
  const anilistId = Number(animeId) || null;

  useEffect(() => {
    const controller = new AbortController();
    let hls: import("hls.js").default | undefined;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let settled = false;

    setStatus("loading");
    setMessage("");
    setSource("");

    const fail = (reason: string) => {
      if (settled || controller.signal.aborted) return;
      settled = true;
      if (watchdog) clearTimeout(watchdog);
      hls?.destroy();
      setStatus("error");
      setMessage(reason);
      failure.current(reason);
    };

    const run = async () => {
      try {
        const stream = await resolveExtraStream({
          titles: titlesKey.split("|").filter(Boolean),
          episode: episodeNumber,
          provider,
          track,
          anilistId,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const element = video.current;
        if (!element) return;
        setSource(stream.title ? `${stream.label} · ${stream.title}` : stream.label);

        // A manifest that never produces a frame is the failure mode we care
        // about most, so start the clock before attaching.
        watchdog = setTimeout(() => fail("This source did not start in time"), 25000);
        element.addEventListener(
          "loadeddata",
          () => {
            if (watchdog) clearTimeout(watchdog);
            if (!settled) setStatus("playing");
          },
          { once: true },
        );
        element.addEventListener("error", () => fail("This source stopped responding"), { once: true });

        const { default: Hls } = await import("hls.js");
        if (Hls.isSupported()) {
          hls = new Hls({ maxBufferLength: 30, enableWorker: true });
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal) fail("This source stopped responding");
          });
          hls.loadSource(stream.url);
          hls.attachMedia(element);
        } else if (element.canPlayType("application/vnd.apple.mpegurl")) {
          element.src = stream.url;
        } else {
          fail("This browser cannot play HLS video");
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        fail(error instanceof Error ? error.message : "Could not load Server 5");
      }
    };

    void run();
    return () => {
      controller.abort();
      if (watchdog) clearTimeout(watchdog);
      hls?.destroy();
    };
  }, [animeId, episodeNumber, titlesKey, attempt, provider, track, anilistId]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label htmlFor="server3-source" className="text-muted-foreground">
          Source
        </label>
        <select
          id="server3-source"
          value={provider}
          onChange={(event) => setProvider(event.target.value as ExtraProvider)}
          className="bg-card border border-border rounded-lg px-3 py-2 text-foreground"
        >
          {EXTRA_PROVIDERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="text-muted-foreground">sub only on AniZone · Gotaku and Nexus carry dubs</span>
      </div>
      <div className="relative">
        <video ref={video} controls playsInline className="w-full aspect-video bg-black rounded-xl" />
        {status === "loading" && (
          <div className="absolute inset-0 grid place-items-center pointer-events-none">
            <span className="flex items-center gap-2 text-xs text-white/85">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading Server 5…
            </span>
          </div>
        )}
      </div>
      {status === "error" && (
        <p role="alert" className="text-xs text-red-400">
          {message}{" "}
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="underline inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" /> Try Server 5 again
          </button>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Server 5 streams the video directly, so it has no ads and no iframe.{source ? ` Source: ${source}.` : ""}
      </p>
    </div>
  );
}
