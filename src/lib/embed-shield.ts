/**
 * Third-party players (Server 2, AniFam web sources, movie/TV embeds) run in an
 * iframe we do not control.
 *
 * The ad shield in `ShieldedEmbed` is what keeps them from taking visitors
 * away: it is a transparent layer over the frame that swallows every click, so
 * an ad overlay never receives the user gesture it needs to open a page or a
 * popup. Visitors can unlock the player controls for a short window when the
 * stream needs a click to start, and the shield re-arms by itself.
 *
 * The frame is deliberately **not** sandboxed. Several sources (megaplay and
 * others) detect `sandbox` and refuse to play at all, which turned into a black
 * player with an "Sandboxed our player is not allowed" notice. The click shield
 * gives the same protection without breaking playback.
 */

export const EMBED_SHIELD_KEY = "animeastral-embed-shield-v1";

/** How long an explicit "unlock controls" lasts before the shield re-arms. */
export const EMBED_UNLOCK_MS = 20_000;

/**
 * Permissions the embed may use. It still cannot open windows or navigate the
 * top page without a real user gesture, and the shield never lets one through.
 */
export const EMBED_ALLOW =
  "autoplay; fullscreen; picture-in-picture; encrypted-media";

export function parseEmbedShield(raw: string | null): boolean {
  return raw !== "off";
}

export function readEmbedShield(): boolean {
  try {
    return parseEmbedShield(localStorage.getItem(EMBED_SHIELD_KEY));
  } catch {
    return true;
  }
}

export function saveEmbedShield(enabled: boolean): boolean {
  try {
    localStorage.setItem(EMBED_SHIELD_KEY, enabled ? "on" : "off");
    return true;
  } catch {
    return false;
  }
}
