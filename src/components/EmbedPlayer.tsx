import { useEffect, useState } from "react";
import AvailabilityBadge from "@/components/AvailabilityBadge";

/**
 * Third-party iframe player. The site cannot inspect cross-origin video, so
 * a load timeout or the "Playback not working?" action only marks the embed
 * as failed — it never claims the video itself played.
 */
export default function EmbedPlayer({ src, title }: { src: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (loaded || failed) return;
    const timer = setTimeout(() => setFailed(true), 30000);
    return () => clearTimeout(timer);
  }, [loaded, failed, attempt]);
  const retry = () => {
    setFailed(false);
    setLoaded(false);
    setAttempt((value) => value + 1);
  };
  if (failed)
    return (
      <div role="alert" className="p-8 text-sm text-muted-foreground space-y-3">
        <AvailabilityBadge state="released" unavailable />
        <p>
          This title is officially released, but the embedded stream did not
          work. A release date does not guarantee a working stream.
        </p>
        <button onClick={retry} className="text-accent underline">
          Retry player
        </button>
      </div>
    );
  return (
    <div className="w-full h-full flex flex-col">
      {!loaded && (
        <p role="status" className="p-2 text-xs text-muted-foreground">
          Loading embedded player…
        </p>
      )}
      <iframe
        key={attempt}
        title={`Watch ${title}`}
        src={src}
        className="w-full flex-1 min-h-0"
        allowFullScreen
        allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
      <div className="bg-black/85 p-2 text-xs text-white flex flex-wrap items-center justify-between gap-2">
        <span>
          Embedded player manages its own resume and subtitle settings.
        </span>
        <button onClick={() => setFailed(true)} className="underline">
          Playback not working?
        </button>
      </div>
    </div>
  );
}
