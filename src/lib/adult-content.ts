export function isAdultTitle(title: {
  isAdult?: boolean;
  genres?: string[];
} | null | undefined): boolean {
  return Boolean(
    title?.isAdult ||
      title?.genres?.some((genre) => genre.toLocaleLowerCase() === "hentai"),
  );
}
