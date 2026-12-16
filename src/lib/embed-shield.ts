/**
 * Third-party players (Server 2, AniFam web sources, movie/TV embeds) run in an
 * iframe we do not control. Two things keep them from taking visitors away:
 *
 * 1. `sandbox` — without these permissions the browser itself refuses to let
 *    the iframe navigate the top page or open popup ad tabs, even if its own
 *    script tries. Playback keeps working because scripts, its own origin,
 *    forms and presentation are all still allowed.
 * 2. The ad shield in `ShieldedEmbed` — a transparent layer over the frame that
 *    swallows clicks, so ad overlays inside the player cannot act on a stray
 *    tap. Visitors can unlock the player controls for a short window when the
 *    stream needs a click to start, and the shield re-arms by itself.
 */

export const EMBED_SHIELD_KEY = "animeastral-embed-shield-v1";

/** How long an explicit "unlock controls" lasts before the shield re-arms. */
export const EMBED_UNLOCK_MS = 20_000;

/**
 * No `allow-top-navigation`, no `allow-popups`, no
 * `allow-top-navigation-by-user-activation`: those are exactly what ad pages
 * use to replace the site you are looking at.
 */
export const EMBED_SANDBOX =
  "allow-scripts allow-same-origin allow-presentation allow-forms";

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
