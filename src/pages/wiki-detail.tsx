import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import SaveTitleButton from "@/components/SaveTitleButton";
import AvailabilityBadge from "@/components/AvailabilityBadge";
import { canPlayAnime, animeReleaseState, formatReleaseDate, type PartialReleaseDate } from "@/lib/release";
import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import {
  Star, Users, Heart, Play, Calendar, Tv, ExternalLink,
  ChevronLeft, Loader2, X, Droplets, Library, Check, ChevronDown,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { fetchAnimeDetails, fetchCharacter as fetchCharacterAniList } from "../lib/anilist";
import { ANILIST_STATUS_LABELS, ANIME_STATUSES, MANGA_STATUSES } from "../lib/anilist-auth";
import { isAdultTitle } from "@/lib/adult-content";
import AdultContentGate from "@/components/AdultContentGate";

interface WikiDetail {
  id: number;
  isAdult: boolean;
  title: { english: string | null; romaji: string | null; native: string | null; display: string };
  cover: string;
  banner: string;
  description: string;
  genres: string[];
  tags: { name: string; rank: number }[];
  score: number | null;
  meanScore: number | null;
  popularity: number;
  favourites: number;
  format: string;
  status: string;
  startDate: PartialReleaseDate | null;
  episodes: number | null;
  duration: number | null;
  chapters: number | null;
  volumes: number | null;
  year: number | null;
  season: string | null;
  source: string | null;
  studios: string[];
  characters: {
    id: number;
    name: string;
    image: string;
    role: string;
    voiceActor: { name: string; image: string } | null;
  }[];
  relations: {
    id: number;
    title: string;
    cover: string;
    format: string;
    year: number | null;
    relationType: string;
  }[];
  trailer: { id: string; site: string } | null;
  nextAiring: { episode: number; timeUntilAiring: number } | null;
}

interface CharacterDetail {
  id: number;
  name: { full: string; native: string; alternatives: string[] };
  image: string;
  description: string;
  gender: string | null;
  age: string | null;
  bloodType: string | null;
  dateOfBirth: { year?: number; month?: number; day?: number } | null;
  appearances: {
    id: number;
    title: string;
    cover: string;
    format: string;
    year: number | null;
    role: string;
  }[];
}

async function fetchDetails(id: string): Promise<WikiDetail> {
  return fetchAnimeDetails(Number(id));
}

async function fetchCharacter(id: number): Promise<CharacterDetail> {
  return fetchCharacterAniList(id);
}

function StatBlock({ label, value }: { label: string; value: string | number | null }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="bg-muted/40 border border-border rounded-lg px-3 py-2.5 text-center">
      <p className="text-xs text-muted-foreground mb-0.5">{label}</p>
      <p className="text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function formatStatus(s: string) {
  const m: Record<string, string> = {
    FINISHED: "Finished", RELEASING: "Airing",
    NOT_YET_RELEASED: "Upcoming", CANCELLED: "Cancelled", HIATUS: "Hiatus",
  };
  return m[s] ?? s;
}

function formatSeason(s: string | null) {
  if (!s) return null;
  return s.charAt(0) + s.slice(1).toLowerCase();
}

function formatRelationType(r: string) {
  const m: Record<string, string> = {
    SEQUEL: "Sequel", PREQUEL: "Prequel", SIDE_STORY: "Side Story", ADAPTATION: "Adaptation",
  };
  return m[r] ?? r;
}

function CharacterModal({ charId, onClose }: { charId: number; onClose: () => void }) {
  const trigger = useRef<HTMLElement | null>(typeof document !== "undefined" ? document.activeElement as HTMLElement : null);
  const { data, isLoading } = useQuery<CharacterDetail>({
    queryKey: ["character", charId],
    queryFn: () => fetchCharacter(charId),
    staleTime: 10 * 60 * 1000,
  });

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }} className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 block" aria-describedby="character-description" hideClose>
        <DialogTitle className="sr-only">{data?.name.full || "Character details"}</DialogTitle>
        <DialogDescription id="character-description" className="sr-only">Character biography and appearances from AniList.</DialogDescription>
        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
          </div>
        ) : !data ? (
          <div className="flex items-center justify-center h-64 text-sm text-muted-foreground">
            Failed to load character.
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex items-start gap-3 sm:gap-5 p-4 sm:p-6 pb-4 border-b border-border">
              <div className="w-20 sm:w-24 aspect-[3/4] rounded-xl overflow-hidden border border-border bg-muted shrink-0">
                {data.image && (
                  <img src={data.image} alt={data.name.full} className="w-full h-full object-cover" />
                )}
              </div>
              <div className="flex-1 min-w-0 pt-1">
                <h2 className="text-xl font-bold text-foreground leading-tight">{data.name.full}</h2>
                {data.name.native && (
                  <p className="text-sm text-muted-foreground mb-2">{data.name.native}</p>
                )}
                {data.name.alternatives.length > 0 && (
                  <p className="text-xs text-muted-foreground mb-3">
                    Also known as: {data.name.alternatives.join(", ")}
                  </p>
                )}
                <div className="flex flex-wrap gap-3">
                  {data.gender && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                      <Users className="w-3 h-3" /> {data.gender}
                    </span>
                  )}
                  {data.age && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                      <Calendar className="w-3 h-3" /> Age {data.age}
                    </span>
                  )}
                  {data.bloodType && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                      <Droplets className="w-3 h-3" /> {data.bloodType}
                    </span>
                  )}
                </div>
              </div>
              <button
                aria-label="Close character details"
                onClick={onClose}
                className="shrink-0 p-1.5 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-6 space-y-6">
              {data.description && (
                <div>
                  <h3 className="text-sm font-bold text-foreground mb-2">About</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed line-clamp-6">
                    {data.description}
                  </p>
                </div>
              )}

              {data.appearances.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-foreground mb-3">Appearances</h3>
                  <div className="flex gap-3 overflow-x-auto pb-1">
                    {data.appearances.map((ap) => (
                      <Link
                        key={ap.id}
                        href={`/wiki/${ap.id}`}
                        onClick={onClose}
                        className="shrink-0 w-20 group cursor-pointer"
                      >
                        <div className="aspect-[2/3] rounded-lg overflow-hidden border border-border bg-muted mb-1">
                          {ap.cover ? (
                            <img src={ap.cover} alt={ap.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Tv className="w-4 h-4 text-muted-foreground/40" />
                            </div>
                          )}
                        </div>
                        <p className="text-[10px] text-foreground font-medium truncate">{ap.title}</p>
                        <p className="text-[9px] text-muted-foreground capitalize">{ap.role.toLowerCase()}</p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              <a
                href={`https://anilist.co/character/${data.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <ExternalLink className="w-3 h-3" /> View on AniList
              </a>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function LibraryButton({
  mediaId, animeTitle, animeCover, isRead,
}: { mediaId: string; animeTitle: string; animeCover: string; isRead: boolean }) {
  const { isLoggedIn, getEntry, saveEntry } = useAuth();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const numericId = Number(mediaId);
  const mediaType = isRead ? "MANGA" : "ANIME";
  const existing = getEntry(numericId);
  const statuses = isRead ? MANGA_STATUSES : ANIME_STATUSES;

  if (!isLoggedIn) {
    return (
      <a href="/profile" className="w-full inline-flex items-center justify-center gap-2 bg-muted border border-border text-muted-foreground px-3 py-2 rounded text-xs font-semibold hover:bg-muted/70 transition-colors">
        <Library className="w-3.5 h-3.5" /> Sign in to save
      </a>
    );
  }

  async function selectStatus(status: string) {
    setSaving(true);
    setOpen(false);
    try {
      await saveEntry(numericId, status, animeTitle, animeCover, mediaType);
    } catch {
      // saveEntry already logs the error; keep the button usable either way
    }
    setSaving(false);
  }

  return (
    <div className="relative w-full">
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={saving}
        className="w-full inline-flex items-center justify-center gap-2 bg-muted border border-border text-foreground px-3 py-2 rounded text-xs font-semibold hover:bg-muted/70 transition-colors disabled:opacity-50"
      >
        {existing ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Library className="w-3.5 h-3.5" />}
        {existing ? ANILIST_STATUS_LABELS[existing.status] : "Add to Library"}
        <ChevronDown className="w-3 h-3 ml-auto" />
      </button>
      {open && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-xl z-20 overflow-hidden">
          {statuses.map((s) => (
            <button key={s} onClick={() => selectStatus(s)}
              className={`w-full flex items-center justify-between px-3 py-2 text-xs text-left hover:bg-muted/60 transition-colors ${existing?.status === s ? "text-accent font-semibold" : "text-foreground"}`}>
              {ANILIST_STATUS_LABELS[s]}
              {existing?.status === s && <Check className="w-3 h-3" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function WikiDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [selectedCharId, setSelectedCharId] = useState<number | null>(null);
  const { adultContentUnlocked } = useAuth();

  const { data, isLoading, isError } = useQuery<WikiDetail>({
    queryKey: ["wiki-detail", id],
    queryFn: () => fetchDetails(id),
    staleTime: 10 * 60 * 1000,
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">Could not load this title.</p>
        <Link href="/wiki" className="text-accent text-sm hover:underline">← Back to Wiki</Link>
      </div>
    );
  }

  if (isAdultTitle(data) && !adultContentUnlocked) {
    return (
      <div className="min-h-screen bg-background px-4 pt-24 pb-16">
        <AdultContentGate className="mx-auto max-w-3xl rounded-2xl" isAdult>
          <article className="overflow-hidden rounded-2xl border border-border bg-card">
            {data.banner && <img src={data.banner} alt="" className="h-48 w-full object-cover" />}
            <div className="flex flex-col gap-5 p-6 sm:flex-row">
              {data.cover && <img src={data.cover} alt={data.title.display} className="w-36 rounded-lg object-cover" />}
              <div>
                <h1 className="text-2xl font-bold">{data.title.display}</h1>
                <p className="mt-2 text-sm text-muted-foreground">18+ title · {data.genres.join(" · ")}</p>
                <p className="mt-4 text-sm text-muted-foreground">Title details and playback are blurred until you sign in and confirm you are 18 or older.</p>
              </div>
            </div>
          </article>
        </AdultContentGate>
        <div className="mt-5 text-center">
          <Link href="/wiki" className="text-accent text-sm hover:underline">Back to Wiki</Link>
        </div>
      </div>
    );
  }

  const isRead = ["MANGA", "NOVEL", "ONE_SHOT", "MANHWA", "MANHUA"].includes(data.format);
  // Genre and tag chips open Browse with that filter applied.
  const browseHref = (name: string, key: "genre" | "tag") =>
    `${isRead ? "/wiki?type=MANGA&" : "/anime?"}${key}=${encodeURIComponent(name)}`;
  const mainChars = data.characters.filter((c) => c.role === "MAIN");
  const supportChars = data.characters.filter((c) => c.role === "SUPPORTING").slice(0, 6);
  const allChars = [...mainChars, ...supportChars];

  const actions = (
    <>
      {!isRead && (!canPlayAnime(data) ? (
        <div className="rounded-lg border border-border bg-muted p-2 text-center">
          <p className="text-xs font-semibold text-accent">Coming soon</p>
          <p className="text-[11px] text-muted-foreground mt-1">{formatReleaseDate(data.startDate, data.year)}</p>
          <p className="text-[10px] text-muted-foreground mt-1">Watching unlocks after official release.</p>
        </div>
      ) : (
        <Link
          href={`/watch/${data.id}`}
          className="w-full inline-flex items-center justify-center gap-2 bg-accent text-accent-foreground px-3 py-2 rounded text-xs font-semibold hover:bg-accent/90 transition-colors"
        >
          <Play className="w-3.5 h-3.5 fill-accent-foreground" /> Watch Now
        </Link>
      ))}
      {!isRead && <SaveTitleButton item={{ id: data.id, kind: "anime", title: data.title.display, cover: data.cover }} />}
      <LibraryButton mediaId={String(data.id)} animeTitle={data.title.display} animeCover={data.cover} isRead={isRead} />
    </>
  );

  return (
    <div className="min-h-screen bg-background">
      {selectedCharId !== null && (
        <CharacterModal charId={selectedCharId} onClose={() => setSelectedCharId(null)} />
      )}

      {/* Banner */}
      <div className="relative h-56 sm:h-72 overflow-hidden">
        {data.banner || data.cover ? (
          <img src={data.banner || data.cover} alt={data.title.display} className="w-full h-full object-cover object-top" />
        ) : (
          <div className="w-full h-full bg-muted" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-background/80 to-transparent" />
        <Link
          href="/wiki"
          className="absolute top-16 left-4 sm:left-6 flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition-colors bg-black/30 px-3 py-1.5 rounded-full backdrop-blur-sm"
        >
          <ChevronLeft className="w-4 h-4" /> Wiki
        </Link>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-20 -mt-20 relative z-10">
        <div className="flex flex-col sm:flex-row gap-5 sm:gap-8">
          {/* Cover — centered on mobile, side column on sm+ */}
          <div className="sm:w-40 shrink-0 flex flex-col items-center sm:items-start">
            <div className="w-36 sm:w-full aspect-[2/3] rounded-xl overflow-hidden border-2 border-border shadow-xl bg-muted">
              {data.cover && <img src={data.cover} alt={data.title.display} className="w-full h-full object-cover" />}
            </div>
            {/* Action buttons — under the cover on sm+ */}
            <div className="hidden sm:flex flex-col gap-2 mt-3 w-full">
              {actions}
            </div>
          </div>

          {/* Info — centered on mobile, left-aligned column on sm+ */}
          <div className="flex-1 min-w-0 flex flex-col items-center sm:items-start text-center sm:text-left sm:pt-24">
            {data.title.native && <p className="text-xs text-muted-foreground mb-1 break-words">{data.title.native}</p>}
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground leading-tight mb-1 break-words">
              {data.title.display}
            </h1>
            {data.title.romaji && data.title.romaji !== data.title.display && (
              <p className="text-sm text-muted-foreground mb-3 break-words">{data.title.romaji}</p>
            )}

            {!isRead && <div className="mb-3"><AvailabilityBadge state={animeReleaseState(data)} /><p className="text-xs text-muted-foreground mt-1">Official release does not guarantee a stream is available.</p></div>}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3 mb-4">
              {data.score && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent/15 border border-accent/30 text-accent text-sm font-bold">
                  <Star className="w-3.5 h-3.5 fill-accent" />
                  {(data.score / 10).toFixed(1)}
                </span>
              )}
              {data.popularity > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="w-3.5 h-3.5" /> {data.popularity.toLocaleString()} members
                </span>
              )}
              {data.favourites > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Heart className="w-3.5 h-3.5" /> {data.favourites.toLocaleString()} favourites
                </span>
              )}
              <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                data.status === "RELEASING" ? "bg-green-500/15 text-green-400 border border-green-500/30" :
                data.status === "FINISHED" ? "bg-muted text-muted-foreground border border-border" :
                "bg-yellow-500/15 text-yellow-400 border border-yellow-500/30"
              }`}>
                {isRead && data.status === "RELEASING" ? "Publishing" : formatStatus(data.status)}
              </span>
            </div>

            <div className="flex flex-wrap justify-center sm:justify-start gap-1.5">
              {data.genres.map((g) => (
                <Link
                  key={g}
                  href={browseHref(g, "genre")}
                  title={`Browse all ${isRead ? "manga" : "anime"} in ${g}`}
                  className="text-xs px-2 py-0.5 rounded border border-border bg-muted text-muted-foreground hover:border-accent/40 hover:text-foreground transition-colors"
                >
                  {g}
                </Link>
              ))}
            </div>
          </div>

          {/* Action buttons — full width below the info on mobile */}
          <div className="sm:hidden w-full flex flex-col gap-2">
            {actions}
          </div>
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 mt-6 mb-8">
          <StatBlock label="Format" value={data.format} />
          <StatBlock label={data.episodes ? "Episodes" : "Chapters"} value={data.episodes ?? data.chapters} />
          {data.duration && <StatBlock label="Duration" value={`${data.duration} min`} />}
          {data.volumes && <StatBlock label="Volumes" value={data.volumes} />}
          <StatBlock label="Year" value={data.year} />
          {data.season && <StatBlock label="Season" value={formatSeason(data.season)} />}
          {data.source && <StatBlock label="Source" value={data.source.replace(/_/g, " ")} />}
          {data.studios.length > 0 && <StatBlock label="Studio" value={data.studios[0]} />}
        </div>

        {/* Next airing */}
        {data.nextAiring && (
          <div className="flex items-center gap-2 mb-6 text-sm text-muted-foreground bg-muted/40 border border-border rounded-lg px-4 py-2.5 w-fit">
            <Calendar className="w-4 h-4 text-accent" />
            <span>
              Episode {data.nextAiring.episode} airing in{" "}
              <strong className="text-foreground">
                {Math.floor(data.nextAiring.timeUntilAiring / 86400)}d{" "}
                {Math.floor((data.nextAiring.timeUntilAiring % 86400) / 3600)}h
              </strong>
            </span>
          </div>
        )}

        {/* Synopsis */}
        <section className="mb-10">
          <h2 className="text-base font-bold text-foreground mb-3">Synopsis</h2>
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
            {data.description?.trim() || "No description is available from AniList yet."}
          </p>
        </section>

        {/* Characters */}
        <section className="mb-10">
          <h2 className="text-base font-bold text-foreground mb-4">Characters</h2>
          {allChars.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {allChars.map((char) => (
                <button
                  key={char.id}
                  onClick={() => setSelectedCharId(char.id)}
                  className="group text-left"
                >
                  <div className="aspect-[3/4] rounded-lg overflow-hidden border border-border bg-muted mb-1.5 relative cursor-pointer">
                    {char.image ? (
                      <img src={char.image} alt={char.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Users className="w-5 h-5 text-muted-foreground/40" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                      <span className="text-white text-[10px] font-bold bg-black/60 px-2 py-0.5 rounded">View</span>
                    </div>
                  </div>
                  <p className="text-xs text-foreground font-medium truncate">{char.name}</p>
                  <p className="text-[10px] text-muted-foreground capitalize">{char.role.toLowerCase()}</p>
                  {char.voiceActor && (
                    <p className="text-[10px] text-muted-foreground/70 truncate">{char.voiceActor.name}</p>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No character information is available from AniList yet.</p>
          )}
        </section>

        {/* Tags */}
        {data.tags.length > 0 && (
          <section className="mb-10">
            <h2 className="text-base font-bold text-foreground mb-3">Tags</h2>
            <div className="flex flex-wrap gap-2">
              {data.tags.map((tag) => (
                <Link
                  key={tag.name}
                  href={browseHref(tag.name, "tag")}
                  title={`Browse all ${isRead ? "manga" : "anime"} tagged ${tag.name}`}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded border border-border bg-muted/50 text-muted-foreground hover:border-accent/40 hover:text-foreground transition-colors"
                >
                  {tag.name}
                  <span className="text-accent text-[10px] font-bold">{tag.rank}%</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Trailer */}
        {data.trailer?.site === "youtube" && (
          <section className="mb-10">
            <h2 className="text-base font-bold text-foreground mb-3">Trailer</h2>
            <div className="aspect-video max-w-xl rounded-xl overflow-hidden border border-border">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${data.trailer.id}`}
                title="Trailer"
                className="w-full h-full"
                allow="autoplay; encrypted-media"
                allowFullScreen
              />
            </div>
          </section>
        )}

        {/* Relations */}
        {data.relations.length > 0 && (
          <section className="mb-10">
            <h2 className="text-base font-bold text-foreground mb-4">Related</h2>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {data.relations.map((rel) => (
                <Link key={rel.id} href={`/wiki/${rel.id}`} className="shrink-0 w-28 group cursor-pointer">
                  <div className="aspect-[2/3] rounded-lg overflow-hidden border border-border bg-muted mb-1.5">
                    {rel.cover ? (
                      <img src={rel.cover} alt={rel.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Tv className="w-5 h-5 text-muted-foreground/40" />
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-foreground font-medium truncate">{rel.title}</p>
                  <p className="text-[10px] text-muted-foreground">{formatRelationType(rel.relationType)}</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        <a
          href={`https://anilist.co/${isRead ? "manga" : "anime"}/${data.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" /> View on AniList
        </a>
      </div>
    </div>
  );
}
