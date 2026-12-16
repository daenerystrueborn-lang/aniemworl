/**
 * One place for server numbering. The picker shows numbers only, so the keys
 * below are code identifiers and must not be rendered as labels: visitors see
 * "Server 1…5", never a provider name.
 */
export type PlayerMode = "vidsrc" | "original" | "mirudl" | "anifam" | "anizone";

/** Order == the number in the picker. 2 is the hosted embed fallback. */
export const SERVER_ORDER: PlayerMode[] = ["vidsrc", "original", "mirudl", "anifam", "anizone"];
