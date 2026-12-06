import { readPlayerPreferences, savePlayerPreferences, readPlaybackPosition, savePlaybackPosition, resumePosition } from "@/lib/player-preferences";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Play, RotateCcw, SkipForward, FastForward } from "lucide-react";
import { getMiruSession, type MiruSession } from "@/lib/mirudl";
import { subtitleTrackIndex, toWebVtt, manifestHasSubtitleTracks, type SubtitleFile } from "@/lib/subtitles";
import { resolveRenderPlayback } from "@/lib/render-download";
import { DEFAULT_INTRO_END, fetchIntroSkip, type IntroSkip } from "@/lib/skip-times";

export default function MiruPlayer({ episodeId, episodeNumber, title, onPrev, onNext, hasPrev, hasNext, track, onTrackChange, onFailure, quality, onQualityChange, onDownload, downloading, onCancelDownload, animeId, malId, titles }: {
  animeId: string; malId: number | null; titles: string[];
  episodeId?: string; episodeNumber: number; title: string; onPrev: () => void; onNext: () => void; hasPrev: boolean; hasNext: boolean;
  quality: string; onQualityChange: (quality: string) => void; onDownload: () => void; downloading: boolean; onCancelDownload: () => void;
  track: "sub" | "dub"; onTrackChange: (track: "sub" | "dub") => void; onFailure: (message: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const resumeAt = useRef(0);
  const skipAutoSubtitleLookup = useRef(false);
  const failureRef = useRef(onFailure);
  failureRef.current = onFailure;
  const [session, setSession] = useState<MiruSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [autoNext, setAutoNext] = useState(() => readPlayerPreferences().autoNext);
  const [subtitle, setSubtitle] = useState(() => readPlayerPreferences().subtitle);
  const [attempt, setAttempt] = useState(0);
  const [storageWarning, setStorageWarning] = useState("");
  const [resumeMessage, setResumeMessage] = useState("");
  useEffect(() => {
    if (!savePlayerPreferences({ autoNext, subtitle })) setStorageWarning("Browser storage is unavailable. Preferences and resume may not be saved.");
  }, [autoNext, subtitle]);
  const [alternate, setAlternate] = useState<{ animeId: string; episodeNumber: number; url: string; subtitles: SubtitleFile[] } | null>(null);
  const [subtitleMessage, setSubtitleMessage] = useState("");
  const [fileMessage, setFileMessage] = useState("");
  const activeAlternate = track === "sub" && alternate?.animeId === animeId && alternate.episodeNumber === episodeNumber ? alternate : null;
  useEffect(() => {
    skipAutoSubtitleLookup.current = false;
    setAlternate(null); setSubtitleMessage("");
  }, [animeId, episodeNumber, track]);

  // ── Skip intro + next-episode overlay ────────────────────────────
  const [intro, setIntro] = useState<IntroSkip | null>(null);
  const introRef = useRef<IntroSkip | null>(null);
  introRef.current = intro;
  const [showSkipIntro, setShowSkipIntro] = useState(false);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    setIntro(null); setShowSkipIntro(false); setEnded(false);
    if (!malId) return;
    const controller = new AbortController();
    let cancelled = false;
    fetchIntroSkip(malId, episodeNumber, controller.signal)
      .then((interval) => { if (!cancelled && interval) setIntro(interval); })
      .catch(() => { /* fetchIntroSkip falls back to the default window itself */ });
    return () => { cancelled = true; controller.abort(); };
  }, [malId, episodeNumber, animeId, track, quality, attempt]);

  useEffect(() => {
    resumeAt.current = readPlaybackPosition(animeId, episodeNumber);
    setResumeMessage(resumeAt.current ? `Resuming from ${Math.floor(resumeAt.current / 60)}:${String(Math.floor(resumeAt.current % 60)).padStart(2, "0")}` : "");
  }, [animeId, episodeNumber]);

  useEffect(() => {
    const controller = new AbortController();
    let hls: import("hls.js").default | null = null;
    let removeMetadataListener = () => {};
    let removeProgressListeners = () => {};
    const el = video.current;
    setSession(null); setError(""); setFileMessage("");
    const attached: HTMLTrackElement[] = [];
    const objectUrls: string[] = [];
    if (!episodeId || !el) { setLoading(false); return () => controller.abort(); }
    if (!resumeAt.current) resumeAt.current = readPlaybackPosition(animeId, episodeNumber);
    const prefs = readPlayerPreferences();
    el.volume = prefs.volume; el.muted = prefs.muted;
    let lastSave = 0;
    const saveProgress = () => {
      if (el.currentTime > 0 && !savePlaybackPosition(animeId, episodeNumber, el.currentTime, el.duration)) setStorageWarning("Playback position could not be saved on this browser.");
    };
    const onTime = () => { if (Date.now() - lastSave > 10000) { lastSave = Date.now(); saveProgress(); } };
    const saveVolume = () => { savePlayerPreferences({ volume: el.volume, muted: el.muted }); };
    const restore = () => {
      const target = resumePosition(resumeAt.current, el.duration);
      if (target) { try { el.currentTime = target; } catch { /* not seekable yet */ } }
      resumeAt.current = 0;
    };
    el.addEventListener("loadedmetadata", restore, { once: true });
    window.addEventListener("pagehide", saveProgress);
    el.addEventListener("timeupdate", onTime); el.addEventListener("pause", saveProgress); el.addEventListener("volumechange", saveVolume);
    const updateSkipIntro = () => {
      const interval = introRef.current;
      setShowSkipIntro(
        !!interval && !el.ended && el.currentTime >= interval.start - 0.5 && el.currentTime < interval.end - 1,
      );
    };
    el.addEventListener("timeupdate", updateSkipIntro);
    removeProgressListeners = () => {
      saveProgress();
      window.removeEventListener("pagehide", saveProgress);
      el.removeEventListener("loadedmetadata", restore); el.removeEventListener("timeupdate", onTime); el.removeEventListener("pause", saveProgress); el.removeEventListener("volumechange", saveVolume);
      el.removeEventListener("timeupdate", updateSkipIntro);
    };
    setLoading(true);
    let failed = false;
    let ready = false;
    let timer: ReturnType<typeof setTimeout>;
    const fail = (message: string) => {
      if (controller.signal.aborted || failed) return;
      failed = true;
      clearTimeout(timer);
      setLoading(false);
      if (activeAlternate) {
        skipAutoSubtitleLookup.current = true;
        setAlternate(null);
        setSubtitleMessage("The alternate stream could not play. Returned to Server 1.");
      } else {
        setError(message);
        failureRef.current(message);
      }
    };
    const onReady = () => {
      if (controller.signal.aborted || failed) return;
      ready = true;
      clearTimeout(timer);
      setLoading(false);
    };
    const onMediaError = () => { if (el.error) fail("Server 1 could not play this episode."); };
    el.addEventListener("canplay", onReady);
    el.addEventListener("error", onMediaError);
    timer = setTimeout(() => { if (!ready) fail("Server 1 took too long to load."); }, 30_000);
    const getSession = async (): Promise<MiruSession | null> => {
      if (activeAlternate) return { proxyHlsUrl: activeAlternate.url, proxySelectedHlsUrl: activeAlternate.url, downloadUrl: "", variants: [], selectedQuality: "Auto", subtitles: activeAlternate.subtitles };
      const original = await getMiruSession(episodeId, track, quality, controller.signal);
      if (track !== "sub" || original.subtitles.length || skipAutoSubtitleLookup.current) return original;
      skipAutoSubtitleLookup.current = true;
      // Check the master before looking elsewhere. A source may also have burned-in subtitles.
      try {
        const manifest = await fetch(original.proxyHlsUrl, { signal: controller.signal });
        if (!manifest.ok || manifestHasSubtitleTracks(await manifest.text())) return original;
      } catch { return original; }
      if (controller.signal.aborted) return null;
      const lookup = new AbortController();
      const abortLookup = () => lookup.abort();
      controller.signal.addEventListener("abort", abortLookup, { once: true });
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const candidate = await Promise.race([
          resolveRenderPlayback({ animeId, malId, titles, episodeNumber, track: "sub", signal: lookup.signal }),
          new Promise<null>((resolve) => { timer = setTimeout(() => { resolve(null); lookup.abort(); }, 7000); }),
        ]);
        if (controller.signal.aborted) return null;
        if (candidate?.subtitles.length) {
          setAlternate({ animeId, episodeNumber, ...candidate });
          setSubtitleMessage("Using a matching alternate stream with subtitles.");
          return null;
        }
      } catch { /* Keep the original stream when no verified alternate is available. */ }
      finally { if (timer) clearTimeout(timer); controller.signal.removeEventListener("abort", abortLookup); lookup.abort(); }
      if (!controller.signal.aborted) setSubtitleMessage("No selectable subtitle track was found. The video may have subtitles burned in. Try Server 2 if needed.");
      return original;
    };
    getSession().then(async (result) => {
      if (!result || controller.signal.aborted || failed) return;
      setSession(result);
      const src = result.proxyHlsUrl;
      if (track === "sub" && result.subtitles.length) {
        const selected = subtitleTrackIndex(result.subtitles.map((item) => ({ lang: item.lang, name: item.label, default: item.default })), subtitle);
        // Fetch through the server's signed proxy and normalize SRT to WebVTT.
        void Promise.allSettled(result.subtitles.map(async (item, index) => {
          const response = await fetch(item.url, { signal: controller.signal });
          if (!response.ok) throw new Error("Subtitle fetch failed");
          const vtt = toWebVtt(await response.text());
          if (controller.signal.aborted) return;
          const objectUrl = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
          objectUrls.push(objectUrl);
          const element = document.createElement("track");
          element.kind = "subtitles"; element.label = item.label; element.srclang = item.lang;
          element.src = objectUrl; element.default = index === selected;
          el.appendChild(element); attached.push(element);
          if (index === selected) element.track.mode = "showing";
        })).then((results) => {
          if (controller.signal.aborted) return;
          if (results[selected]?.status === "rejected") setFileMessage("The subtitle file could not be loaded. Try another source.");
        });
      }
      const play = () => {
        if (controller.signal.aborted || failed) return;
        if (el.readyState >= 1 && resumeAt.current > 0) restore();
        // Autoplay can be blocked by the browser; that is not a server failure.
        void el.play().catch(() => {});
      };
      const { default: Hls } = await import("hls.js");
      if (controller.signal.aborted || failed) return;
      if (Hls.isSupported()) {
        hls = new Hls();
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (quality !== "auto") {
            const levels = hls?.levels || [];
            const target = quality === "highest" ? Math.max(...levels.map((level) => level.height)) : Number.parseInt(activeAlternate ? quality : result.selectedQuality, 10);
            const index = levels.findIndex((level) => level.height === target);
            if (hls && index >= 0) hls.currentLevel = index;
          }
          play();
        });
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_event, data) => {
          if (!hls || track !== "sub" || result.subtitles.length || !data.subtitleTracks.length) return;
          hls.subtitleTrack = subtitleTrackIndex(data.subtitleTracks, subtitle);
          hls.subtitleDisplay = subtitle !== "off";
        });
        hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) fail("Server 1 could not play this episode."); });
        hls.loadSource(src); hls.attachMedia(el);
      } else if (el.canPlayType("application/vnd.apple.mpegurl")) {
        const showSubtitles = () => {
          if (track !== "sub") return;
          const tracks = Array.from(el.textTracks).filter((item) => item.kind === "subtitles" || item.kind === "captions");
          const selectedIndex = subtitleTrackIndex(tracks.map(item => ({ lang: item.language, name: item.label })), subtitle);
          tracks.forEach((item, index) => { item.mode = index === selectedIndex ? "showing" : "disabled"; });
        };
        el.textTracks.addEventListener("addtrack", showSubtitles);
        el.src = src; el.addEventListener("loadedmetadata", play, { once: true });
        el.addEventListener("loadedmetadata", showSubtitles, { once: true });
        removeMetadataListener = () => { el.removeEventListener("loadedmetadata", play); el.removeEventListener("loadedmetadata", showSubtitles); el.textTracks.removeEventListener("addtrack", showSubtitles); };
        el.load();
      } else fail("This browser does not support Server 1 playback.");
    }).catch((err) => { if (!controller.signal.aborted) fail(err instanceof Error ? err.message : "Server 1 could not load the episode."); });
    return () => {
      controller.abort(); clearTimeout(timer); removeMetadataListener(); removeProgressListeners();
      el.removeEventListener("canplay", onReady); el.removeEventListener("error", onMediaError);
      hls?.destroy(); attached.forEach((element) => element.remove()); objectUrls.forEach((url) => URL.revokeObjectURL(url));
      el.pause(); el.removeAttribute("src"); el.load();
    };
  }, [episodeId, episodeNumber, animeId, malId, titles, track, quality, activeAlternate, subtitle, attempt]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <label htmlFor="miru-track" className="text-xs text-muted-foreground">Language</label>
        <select id="miru-track" value={track} onChange={(e) => { resumeAt.current = video.current?.currentTime || 0; onTrackChange(e.target.value as "sub" | "dub"); }} className="bg-card border border-border rounded-lg px-3 py-2 text-xs text-foreground"><option value="sub">Sub</option><option value="dub">Dub</option></select>
        <label htmlFor="miru-quality" className="text-xs text-muted-foreground">Quality</label>
        <select id="miru-quality" value={quality} onChange={(e) => { resumeAt.current = video.current?.currentTime || 0; onQualityChange(e.target.value); }} className="bg-card border border-border rounded-lg px-3 py-2 text-xs text-foreground">
          <option value="auto">Auto</option><option value="highest">Highest available</option>
          {[...new Set(["1080p", "720p", "480p", "360p", ...(quality !== "auto" && quality !== "highest" ? [quality] : []), ...(session?.variants.map((v) => v.label) || [])])].map((q) => <option key={q} value={q}>{q}</option>)}
        </select>
        <label htmlFor="subtitle-language" className="text-xs text-muted-foreground">Subtitles</label>
        <select id="subtitle-language" value={subtitle} onChange={e => { resumeAt.current = video.current?.currentTime || 0; setSubtitle(e.target.value); }} className="bg-card border border-border rounded-lg px-3 py-2 text-xs">
          <option value="en">English</option><option value="ja">Japanese</option><option value="es">Spanish</option><option value="fr">French</option><option value="pt">Portuguese</option><option value="ar">Arabic</option><option value="off">Off (selectable tracks)</option>
        </select>
        {session && !activeAlternate && <span className="text-xs text-muted-foreground">{session.selectedQuality}</span>}
      </div>
      <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-border">
        <video aria-label={`Video player for ${title}, episode ${episodeNumber}`} ref={video} crossOrigin="anonymous" controls playsInline preload="auto" className="w-full h-full" onEnded={() => { if (video.current) savePlaybackPosition(animeId, episodeNumber, video.current.duration, video.current.duration); if (autoNext && hasNext) onNext(); else setEnded(true); }} />
        {!ended && (showSkipIntro || (!!episodeId && !loading)) && (
          <div className="absolute bottom-14 right-3 z-10 flex items-center gap-2">
            {showSkipIntro && (
              <button
                type="button"
                onClick={() => {
                  const el = video.current;
                  if (!el) return;
                  el.currentTime = (introRef.current?.end ?? DEFAULT_INTRO_END) + 0.2;
                  void el.play().catch(() => { /* user can press play manually */ });
                  setShowSkipIntro(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-black/75 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/90"
              >
                <SkipForward className="w-3.5 h-3.5" /> Skip Intro
              </button>
            )}
            {episodeId && !loading && (
              <button
                type="button"
                aria-label="Skip forward ten seconds"
                onClick={() => {
                  const el = video.current;
                  if (!el) return;
                  const limit = Number.isFinite(el.duration) && el.duration > 0 ? el.duration - 0.2 : Infinity;
                  el.currentTime = Math.min(el.currentTime + 10, limit);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-black/75 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/90"
              >
                <FastForward className="w-3.5 h-3.5" /> 10s
              </button>
            )}
          </div>
        )}
        {ended && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85 px-4 text-center">
            <p className="text-sm font-semibold text-white">Episode {episodeNumber} finished</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasNext && (
                <button
                  type="button"
                  onClick={() => { setEnded(false); onNext(); }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-accent-foreground transition-colors hover:bg-accent/90"
                >
                  <Play className="w-4 h-4 fill-accent-foreground" /> Next episode
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const el = video.current;
                  if (!el) return;
                  el.currentTime = 0;
                  void el.play().catch(() => { /* user can press play manually */ });
                  setEnded(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-black/60 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-black/80"
              >
                <RotateCcw className="w-4 h-4" /> Replay
              </button>
            </div>
            {!hasNext && <p className="text-xs text-white/60">You've reached the latest available episode.</p>}
          </div>
        )}
        {loading && <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 gap-2 text-muted-foreground"><Loader2 className="w-8 h-8 animate-spin" /><span className="text-xs">Loading Server 1...</span></div>}
        {!episodeId && <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground px-4 text-center">Select a matching title and episode to play.</div>}
      </div>
      {track === "sub" && <div className="flex flex-wrap items-center gap-2 text-xs">
        {activeAlternate && <button type="button" className="rounded-lg border border-border px-3 py-2" onClick={() => { skipAutoSubtitleLookup.current = true; setAlternate(null); setSubtitleMessage("Returned to the original stream."); resumeAt.current = 0; }}>Original stream</button>}
        <span className="text-muted-foreground">Subtitle availability depends on the source.</span>
      </div>}
      {track === "sub" && (subtitleMessage || fileMessage) && <p role="status" className="text-xs text-muted-foreground">{fileMessage || subtitleMessage}</p>}
      {resumeMessage && <p role="status" className="text-xs text-muted-foreground">{resumeMessage} · Position is saved on this browser.</p>}
      {storageWarning && <p role="status" className="text-xs text-yellow-400">{storageWarning}</p>}
      {error && <div role="alert" className="text-sm text-red-400"><p className="flex gap-2 items-start"><AlertCircle className="w-4 h-4 shrink-0" />Stream unavailable: {error}</p><button onClick={() => setAttempt(value => value + 1)} className="mt-2 underline">Retry Server 1</button></div>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" onClick={onPrev} disabled={!hasPrev} className="rounded-lg border border-border bg-card px-3 py-2 disabled:opacity-40">Previous</button>
        <button type="button" onClick={onNext} disabled={!hasNext} className="rounded-lg border border-border bg-card px-3 py-2 disabled:opacity-40">Next</button>
        <label className="flex items-center gap-1 text-muted-foreground"><input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} /> Auto next</label>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {downloading ? <button type="button" onClick={onCancelDownload} className="rounded-lg border border-border px-3 py-2">View download</button> : <button type="button" onClick={onDownload} disabled={!episodeId} className="rounded-lg bg-accent text-accent-foreground px-3 py-2 font-semibold disabled:opacity-40">Download</button>}
      </div>
    </div>
  );
}
