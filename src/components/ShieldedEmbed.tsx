import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Lock, ShieldCheck, ShieldOff } from "lucide-react";
import {
  EMBED_SANDBOX,
  EMBED_UNLOCK_MS,
  readEmbedShield,
  saveEmbedShield,
} from "@/lib/embed-shield";

type ShieldedEmbedProps = {
  src: string;
  title: string;
  /** Extra explanation shown under the player, e.g. source-specific caveats. */
  note?: string;
  /** "stack" owns its 16:9 box; "fill" fills a fixed-height parent such as an aspect-video wrapper. */
  layout?: "stack" | "fill";
  /** Remount the frame (retry / new episode) without losing the shield state. */
  frameKey?: string;
  loading?: boolean;
  onLoaded?: () => void;
  onFailed?: () => void;
  /** Offered inside the shield when the visitor needs another source. */
  fallback?: ReactNode;
  showSettings?: boolean;
};

/**
 * Our player shell around a third-party embed: the stream still plays inside
 * the frame, but the site — not the ad overlay — owns every click on top of it.
 */
export default function ShieldedEmbed({
  src,
  title,
  note,
  layout = "stack",
  frameKey,
  loading = false,
  onLoaded,
  onFailed,
  fallback,
  showSettings = true,
}: ShieldedEmbedProps) {
  const [shieldOn, setShieldOn] = useState(readEmbedShield);
  const [unlockedUntil, setUnlockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [prompt, setPrompt] = useState(false);
  const [unprotected, setUnprotected] = useState(false);
  const [storageWarning, setStorageWarning] = useState("");

  useEffect(() => {
    if (!unlockedUntil) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= unlockedUntil) setUnlockedUntil(0);
    }, 500);
    return () => clearInterval(timer);
  }, [unlockedUntil]);

  const unlocked = unprotected || !shieldOn || unlockedUntil > now;
  const remaining = Math.max(0, Math.ceil((unlockedUntil - now) / 1000));

  const unlock = () => {
    setUnlockedUntil(Date.now() + EMBED_UNLOCK_MS);
    setNow(Date.now());
    setPrompt(false);
  };

  const relock = () => {
    setUnlockedUntil(0);
    setNow(Date.now());
    setPrompt(false);
  };

  const toggleShield = () => {
    const next = !shieldOn;
    setShieldOn(next);
    if (!saveEmbedShield(next))
      setStorageWarning(
        "Browser storage is unavailable, the shield setting is not saved",
      );
    if (next) relock();
  };

  const frameBox =
    layout === "fill"
      ? "relative flex-1 min-h-0 overflow-hidden rounded-xl border border-border bg-black"
      : "relative aspect-video overflow-hidden rounded-xl border border-border bg-black";

  return (
    <div className={layout === "fill" ? "flex h-full min-h-0 flex-col gap-2" : "space-y-2"}>
      <div className={frameBox}>
        <iframe
          key={frameKey ?? src}
          src={src}
          title={title}
          className="absolute inset-0 h-full w-full"
          sandbox={unprotected ? undefined : EMBED_SANDBOX}
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          referrerPolicy="origin"
          onLoad={onLoaded}
          onError={onFailed}
        />

        {loading && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85">
            <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
          </div>
        )}

        {!unlocked && (
          <div
            className="absolute inset-0 z-20 bg-transparent"
            onClick={() => setPrompt(true)}
            onContextMenu={(event) => event.preventDefault()}
            data-testid="embed-shield"
          >
            <span className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-medium text-white/85 backdrop-blur-sm">
              <ShieldCheck className="h-3 w-3" /> Ad shield on
            </span>
          </div>
        )}

        {unlocked && shieldOn && (
          <div className="absolute right-2 top-2 z-20 flex items-center gap-2">
            <span
              role="status"
              className="rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-medium text-white/85 backdrop-blur-sm"
            >
              Controls unlocked · {remaining}s
            </span>
            <button
              type="button"
              onClick={relock}
              className="rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-black/85"
            >
              Lock now
            </button>
          </div>
        )}

        {prompt && !unlocked && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm space-y-3 rounded-xl border border-border bg-card p-4 text-center">
              <Lock className="mx-auto h-5 w-5 text-accent" />
              <p className="text-sm font-semibold text-foreground">
                Clicks are blocked here
              </p>
              <p className="text-xs text-muted-foreground">
                The video keeps playing under the shield, but ad overlays inside
                this source cannot open pages for you
              </p>
              <button
                type="button"
                onClick={unlock}
                className="w-full rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground"
              >
                Unlock controls for {Math.round(EMBED_UNLOCK_MS / 1000)}s
              </button>
              {fallback}
              <button
                type="button"
                onClick={() => setPrompt(false)}
                className="w-full rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground"
              >
                Keep watching
              </button>
              <button
                type="button"
                onClick={() => { setUnprotected(true); setPrompt(false); }}
                className="w-full text-[11px] text-muted-foreground underline"
              >
                This source will not start, load it without the shield
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p className="min-w-0">
          {unprotected
            ? "Shield off for this player, only do this if the source refuses to start"
            : note ||
            (shieldOn
              ? "Playback keeps running under the shield, unlock controls only if this source needs a click to start"
              : "Ad shield is off, this source can open its own pages when clicked")}
        </p>
        {showSettings && (
          <button
            type="button"
            onClick={toggleShield}
            aria-pressed={shieldOn}
            className="inline-flex shrink-0 items-center gap-1.5 rounded border border-border px-2 py-1 hover:text-foreground"
          >
            {shieldOn ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <ShieldOff className="h-3.5 w-3.5" />
            )}
            Ad shield {shieldOn ? "on" : "off"}
          </button>
        )}
      </div>
      {storageWarning && (
        <p role="status" className="text-xs text-yellow-400">
          {storageWarning}
        </p>
      )}
    </div>
  );
}
