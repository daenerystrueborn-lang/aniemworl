import { useEffect, useRef, useState } from "react";
import { findAniFamEpisode, requestAniFamPlayback, type AniFamOptions, validatedAniFamUrl } from "@/lib/render-download";

type Server = { index: number; label: string; isWebOnly?: boolean };

/** AniFam's API chooses a source initially; retry remaining sources on detectable playback failures. */
export default function AniFamFallback({ animeId, malId, titles, episodeNumber, track, onFailure }: Omit<AniFamOptions, "signal"> & { onFailure: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const failure = useRef(onFailure);
  failure.current = onFailure;
  const [servers, setServers] = useState<Server[]>([]);
  const [selected, setSelected] = useState<number | undefined>();
  const [embed, setEmbed] = useState("");
  const [message, setMessage] = useState("Finding an alternate source…");
  const [choice, setChoice] = useState<number | undefined>();
  const [retry, setRetry] = useState(0);
  const tried = useRef(new Set<number>());
  const titlesKey = titles.join("\u0000");

  useEffect(() => {
    const controller = new AbortController();
    let hls: import("hls.js").default | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let finished = false;
    const el = video.current;
    const next = (available: Server[]) => {
      if (finished || controller.signal.aborted) return;
      finished = true;
      if (timer) clearTimeout(timer);
      hls?.destroy();
      const candidate = available.find((server) => !tried.current.has(server.index));
      if (candidate) { setMessage("Trying another source…"); setChoice(candidate.index); }
      else failure.current();
    };
    const onError = () => next(currentServers);
    let currentServers: Server[] = [];
    setEmbed(""); setMessage("Finding an alternate source…");
    // Bound lookup and startup, including unresponsive upstream services.
    timer = setTimeout(() => next(currentServers), 30000);
    const run = async () => {
      const episodeId = await findAniFamEpisode({ animeId, malId, titles: titlesKey.split("\u0000"), episodeNumber, track, signal: controller.signal });
      const result = await requestAniFamPlayback(episodeId, track, controller.signal, choice);
      if (controller.signal.aborted || finished) return;
      currentServers = Array.isArray(result.servers) ? result.servers.filter((s): s is Server => s && Number.isSafeInteger(s.index) && s.index >= 0 && typeof s.label === "string") : [];
      setServers(currentServers);
      if (typeof result.sourceIndex === "number" && Number.isSafeInteger(result.sourceIndex)) tried.current.add(result.sourceIndex);
      if (choice !== undefined) tried.current.add(choice);
      if (result.status === "entitlement_required") { finished = true; if (timer) clearTimeout(timer); setMessage("This source requires an account or entitlement. Choose another server."); return; }
      if (result.status !== "ready") { next(currentServers); return; }
      setSelected(typeof result.sourceIndex === "number" ? result.sourceIndex : choice);
      if (result.mode === "iframe") {
        const url = validatedAniFamUrl(result.embedUrl, "iframe");
        if (timer) clearTimeout(timer);
        setEmbed(url); setMessage("");
        return;
      }
      const url = validatedAniFamUrl(result.proxyHlsUrl, "hls");
      if (!el) { next(currentServers); return; }
      el.addEventListener("error", onError);
      el.addEventListener("canplay", onReady);
      const { default: Hls } = await import("hls.js");
      if (controller.signal.aborted || finished) return;
      if (Hls.isSupported()) {
        hls = new Hls();
        hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) next(currentServers); });
        hls.loadSource(url); hls.attachMedia(el);
      } else if (el.canPlayType("application/vnd.apple.mpegurl")) el.src = url;
      else next(currentServers);
    };
    function onReady() { if (timer) clearTimeout(timer); setMessage(""); }
    run().catch(() => next(currentServers));
    return () => { finished = true; controller.abort(); if (timer) clearTimeout(timer); hls?.destroy(); el?.removeEventListener("error", onError); el?.removeEventListener("canplay", onReady); if (el) { el.removeAttribute("src"); el.load(); } };
  }, [animeId, malId, titlesKey, episodeNumber, track, choice, retry]);

  function select(index: number) { tried.current = new Set(); if (choice === index) setRetry(value => value + 1); else setChoice(index); }
  return <div className="space-y-2">
    <p role="status" className="text-xs text-muted-foreground">{message || "Using an alternate source."}</p>
    <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-border">
      <video ref={video} controls playsInline className="w-full h-full" hidden={!!embed} />
      {embed && <iframe src={embed} title={`Alternate player, episode ${episodeNumber}`} className="w-full h-full" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="origin" />}
    </div>
    {servers.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Available sources">{servers.map((server, index) => <button key={server.index} type="button" onClick={() => select(server.index)} aria-pressed={selected === server.index} className="rounded border border-border px-3 py-2 text-xs">Source {index + 1}{server.isWebOnly ? " [Web]" : ""}</button>)}</div>}
    {embed && <p className="text-xs text-muted-foreground">Web players cannot report playback errors to this site. If this one does not work, choose another source above.</p>}
  </div>;
}
