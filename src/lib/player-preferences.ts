export const PLAYER_PREFS_KEY = "animeastral-player-preferences-v1";
export const PROGRESS_KEY = "animeastral-playback-progress-v1";
export interface PlayerPreferences {
  track: "sub" | "dub";
  quality: string;
  subtitle: string;
  autoNext: boolean;
  volume: number;
  muted: boolean;
}
export const DEFAULT_PLAYER_PREFERENCES: PlayerPreferences = {
  track: "sub",
  quality: "auto",
  subtitle: "en",
  autoNext: true,
  volume: 1,
  muted: false,
};
export function parsePlayerPreferences(raw: string | null): PlayerPreferences {
  let p: Partial<PlayerPreferences> = {};
  try {
    const value = JSON.parse(raw || "{}");
    if (value && typeof value === "object") p = value;
  } catch {
    /* defaults */
  }
  return {
    track: p.track === "dub" ? "dub" : "sub",
    quality:
      typeof p.quality === "string" &&
      /^(auto|highest|\d{3,4}p)$/.test(p.quality)
        ? p.quality
        : "auto",
    subtitle:
      typeof p.subtitle === "string" &&
      /^(off|[a-z]{2,3}(?:-[A-Za-z]{2,4})?)$/.test(p.subtitle)
        ? p.subtitle
        : "en",
    autoNext: typeof p.autoNext === "boolean" ? p.autoNext : true,
    volume:
      typeof p.volume === "number" && Number.isFinite(p.volume)
        ? Math.max(0, Math.min(1, p.volume))
        : 1,
    muted: p.muted === true,
  };
}
export function readPlayerPreferences() {
  try {
    return parsePlayerPreferences(localStorage.getItem(PLAYER_PREFS_KEY));
  } catch {
    return { ...DEFAULT_PLAYER_PREFERENCES };
  }
}
export function savePlayerPreferences(patch: Partial<PlayerPreferences>) {
  try {
    localStorage.setItem(
      PLAYER_PREFS_KEY,
      JSON.stringify(
        parsePlayerPreferences(
          JSON.stringify({ ...readPlayerPreferences(), ...patch }),
        ),
      ),
    );
    return true;
  } catch {
    return false;
  }
}
interface Position {
  position: number;
  duration: number;
  updatedAt: number;
}
export function parseProgress(raw: string | null): Record<string, Position> {
  try {
    const value = JSON.parse(raw || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([key, p]: [string, any]) =>
          /^\d+:\d+$/.test(key) &&
          p &&
          Number.isFinite(p.position) &&
          p.position >= 0 &&
          Number.isFinite(p.duration) &&
          p.duration > 0 &&
          Number.isFinite(p.updatedAt),
      ),
    ) as Record<string, Position>;
  } catch {
    return {};
  }
}
export function resumePosition(position: number, duration: number) {
  return Number.isFinite(position) &&
    Number.isFinite(duration) &&
    position >= 5 &&
    duration > 0 &&
    position < duration - 15
    ? position
    : 0;
}
export function readPlaybackPosition(animeId: string, episode: number) {
  try {
    const p = parseProgress(localStorage.getItem(PROGRESS_KEY))[
      `${animeId}:${episode}`
    ];
    return p ? resumePosition(p.position, p.duration) : 0;
  } catch {
    return 0;
  }
}
export function savePlaybackPosition(
  animeId: string,
  episode: number,
  position: number,
  duration: number,
) {
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Number.isFinite(position) ||
    position < 0
  )
    return false;
  try {
    const all = parseProgress(localStorage.getItem(PROGRESS_KEY));
    const key = `${animeId}:${episode}`;
    all[key] = {
      position: Math.min(position, duration),
      duration,
      updatedAt: Date.now(),
    };
    const latest = Object.entries(all)
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, 200);
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify(Object.fromEntries(latest)),
    );
    return true;
  } catch {
    return false;
  }
}
