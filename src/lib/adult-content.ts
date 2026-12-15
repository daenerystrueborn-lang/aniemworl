export const ADULT_ACCESS_SESSION_KEY = "animeastral-adult-access";

export function hasAdultAccess(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(ADULT_ACCESS_SESSION_KEY) === "confirmed";
  } catch {
    return false;
  }
}

export function confirmAdultAccess(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(ADULT_ACCESS_SESSION_KEY, "confirmed");
  } catch {
    // Keep the decision in component state if session storage is unavailable.
  }
}

export function isAdultTitle(title: {
  isAdult?: boolean;
  genres?: string[];
} | null | undefined): boolean {
  return Boolean(
    title?.isAdult ||
      title?.genres?.some((genre) => genre.toLocaleLowerCase() === "hentai"),
  );
}
