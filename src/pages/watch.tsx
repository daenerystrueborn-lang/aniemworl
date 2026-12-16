import { readPlayerPreferences, savePlayerPreferences } from "@/lib/player-preferences";
import AvailabilityBadge from "@/components/AvailabilityBadge";
import { canPlayAnime, formatReleaseDate, type PartialReleaseDate } from "@/lib/release";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useLocation, useSearch, Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft, ChevronRight, Loader2, AlertCircle,
  Search, List, Grid3X3, Image as ImageIcon, Play, Download,
} from "lucide-react";
import { apiUrl } from "@/lib/api";
import { fetchAnimeDetails, fetchAnimeSeasons, searchAnimeTitles, type TitleCandidate } from "@/lib/anilist";
import { fetchJikanEpisodes } from "@/lib/jikan";
import EpisodeDownload from "@/components/EpisodeDownload";
import MiruPlayer from "@/components/MiruPlayer";
import AniFamFallback from "@/components/AniFamFallback";
import AniZonePlayer from "@/components/AniZonePlayer";
import EmbedServerPlayer from "@/components/EmbedServerPlayer";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { exactMiruMatch, getMiruEpisodes, searchMiruTitles, normalizeTitle, type MiruTitle } from "@/lib/mirudl";
import { exactTitleCandidates } from "@/lib/title-matching";
import { useEpisodeDownloads } from "@/hooks/useEpisodeDownloads";
import { formatSpeed } from "@/lib/download";
import { server1Failure, withServerTimeout } from "@/lib/server-failover";
import { isAdultTitle } from "@/lib/adult-content";
import AdultContentGate from "@/components/AdultContentGate";
import ShieldedEmbed from "@/components/ShieldedEmbed";
import { useAuth } from "@/lib/auth-context";

interface WikiDetail {
  id: number;
  isAdult: boolean;
  malId: number | null;
  title: { english: string | null; romaji: string | null; native: string | null; display: string };
  cover: string;
  banner: string;
  description: string;
  genres: string[];
  format: string;
  status: string;
  startDate: PartialReleaseDate | null;
  episodes: number | null;
  year: number | null;
  studios: string[];
  relations: { id: number; title: string; format: string; year: number | null; relationType: string }[];
}

interface Episode {
  number: number;
  title: string;
  thumbnail: string | null;
  filler: boolean;
  recap: boolean;
}

async function fetchDetails(id: string): Promise<WikiDetail> {
  return fetchAnimeDetails(Number(id));
}

// Still backend-only: this hits AnimePahe/streaming sources on the VPS,
// so it won't load if the VPS is down (expected — that's the streaming part).
async function fetchEpisodes(anilistId: number): Promise<Episode[]> {
  const res = await fetch(apiUrl(`/api/anime/episodes/${anilistId}`));
  if (!res.ok) throw new Error("Failed");
  const data = await res.json();
  return data.episodes ?? [];
}

type DisplayMode = "list" | "grid" | "image";

function EpisodeList({
  episodes,
  currentEp,
  animeId,
  onSelect,
  onDownload,
  downloading,
}: {
  episodes: Episode[];
  currentEp: number;
  animeId: string;
  onSelect: (ep: number) => void;
  onDownload: (ep: number) => void;
  downloading: (ep: number) => boolean;
}) {
  const [displayMode, setDisplayMode] = useState<DisplayMode>("list");
  const [searchTerm, setSearchTerm] = useState("");
  const [watched, setWatched] = useState<Set<number>>(() => {
    try {
      const raw = localStorage.getItem(`watched-${animeId}`);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  });
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setWatched((prev) => {
      if (prev.has(currentEp)) return prev;
      const next = new Set(prev);
      next.add(currentEp);
      localStorage.setItem(`watched-${animeId}`, JSON.stringify([...next]));
      return next;
    });
  }, [currentEp, animeId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (selectedRef.current && containerRef.current) {
        const el = selectedRef.current;
        const container = containerRef.current;
        if (typeof container.scrollTo !== "function") return;
        const top = el.getBoundingClientRect().top - container.getBoundingClientRect().top;
        container.scrollTo({ top: container.scrollTop + top - container.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [currentEp, displayMode]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return episodes.filter(
      (ep) =>
        String(ep.title ?? "").toLowerCase().includes(q) ||
        String(ep.number ?? "").includes(q),
    );
  }, [episodes, searchTerm]);

  const displayed = filtered;

  return (
    <div className="flex flex-col h-full bg-card rounded-lg overflow-hidden border border-border">
      <div className="px-3 py-2 bg-muted/40 border-b border-border shrink-0">
        <h3 className="text-sm font-bold text-foreground">Episode Playlist</h3>
        <p className="text-[11px] text-muted-foreground">
          {episodes.length} episode{episodes.length === 1 ? "" : "s"}
        </p>
      </div>
      <div className="flex items-center gap-2 px-2 py-1.5 bg-muted/60 border-b border-border shrink-0">
        <div className="flex items-center gap-1 bg-muted border border-border rounded px-2 py-1 flex-1 min-w-0">
          <Search className="w-3 h-3 text-muted-foreground" />
          <input
            type="text"
            placeholder="Filter…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="text-xs bg-transparent text-foreground outline-none w-16"
          />
        </div>

        <button
          onClick={() => setDisplayMode((m) => m === "list" ? "grid" : m === "grid" ? "image" : "list")}
          className="shrink-0 p-1.5 rounded border border-border bg-muted text-muted-foreground hover:text-foreground transition-colors"
        >
          {displayMode === "list" ? <List className="w-3.5 h-3.5" /> : displayMode === "grid" ? <Grid3X3 className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
        </button>
      </div>

      <div
        ref={containerRef}
        className={`overflow-y-auto flex-1 p-1.5 ${displayMode === "grid" ? "grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-1" : "flex flex-col gap-0.5"}`}
      >
        {displayed.map((ep) => {
          const isSelected = ep.number === currentEp;
          const isWatched = watched.has(ep.number);

          const baseClass = "rounded text-left transition-colors cursor-pointer flex items-center";
          const colorClass = isSelected
            ? "bg-accent text-accent-foreground"
            : isWatched
            ? "bg-primary/80 text-primary-foreground hover:brightness-110"
            : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground";

          if (displayMode === "grid") {
            return (
              <div key={ep.number} className={`${baseClass} ${colorClass} justify-between p-1 text-xs font-medium`}>
                <button ref={isSelected ? selectedRef : undefined} onClick={() => onSelect(ep.number)} className="flex-1 py-1" aria-label={`Play episode ${ep.number}`}>
                  {isSelected ? <Play className="w-3 h-3 mx-auto" /> : ep.number}
                </button>
                <button type="button" onClick={() => onDownload(ep.number)} className="p-1" aria-label={`${downloading(ep.number) ? "View download of" : "Download"} episode ${ep.number}`} title={downloading(ep.number) ? "View download" : "Download episode"}>
                  {downloading(ep.number) ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                </button>
              </div>
            );
          }

          return (
            <div key={ep.number} className={`${baseClass} ${colorClass} gap-2 px-2 py-1.5`}>
              <button
                ref={isSelected ? selectedRef : undefined}
                onClick={() => onSelect(ep.number)}
                className="flex items-center gap-2 flex-1 min-w-0 text-left"
              >
                <span className="text-xs font-bold w-7 shrink-0 text-right">
                  {isSelected ? <Play className="w-3 h-3" /> : ep.number}
                </span>
                <span className="text-xs truncate flex-1">{ep.title}</span>
                {ep.filler && <span className="text-[9px] px-1 py-0.5 rounded bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 shrink-0">F</span>}
              </button>
              <button type="button" onClick={() => onDownload(ep.number)} className="p-1 shrink-0" aria-label={`${downloading(ep.number) ? "View download of" : "Download"} episode ${ep.number}`} title={downloading(ep.number) ? "View download" : "Download episode"}>
                {downloading(ep.number) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              </button>
            </div>
          );
        })}
        {displayed.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-6">No episodes found</p>
        )}
      </div>
    </div>
  );
}

function IFramePlayer({ anilistId, episodeNumber, track, onTrackChange, onUseServer1 }: {
  anilistId: string;
  episodeNumber: number;
  track: "sub" | "dub";
  onTrackChange: (track: "sub" | "dub") => void;
  onUseServer1: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(false);
    timer.current = setTimeout(() => { setLoading(false); setError(true); }, 30_000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [anilistId, episodeNumber, track, attempt]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs">
        <label htmlFor="server2-track" className="text-muted-foreground">Language</label>
        <select id="server2-track" value={track} onChange={(e) => onTrackChange(e.target.value as "sub" | "dub")} className="bg-card border border-border rounded-lg px-3 py-2 text-foreground">
          <option value="sub">Sub</option><option value="dub">Dub</option>
        </select>
      </div>
      <ShieldedEmbed
        src={"https://megaplay.buzz/stream/ani/" + encodeURIComponent(anilistId) + "/" + episodeNumber + "/" + track}
        title={"Server 4, episode " + episodeNumber}
        frameKey={anilistId + "-" + episodeNumber + "-" + track + "-" + attempt}
        loading={loading}
        note="This source is a third-party player, our shield blocks its clicks so ads cannot take you away, playback continues under it"
        onLoaded={() => { if (timer.current) clearTimeout(timer.current); setLoading(false); setError(false); }}
        onFailed={() => { if (timer.current) clearTimeout(timer.current); setLoading(false); setError(true); }}
        fallback={
          <button type="button" onClick={onUseServer1} className="w-full rounded-lg border border-border px-3 py-2 text-xs text-foreground">
            Use Server 2 (our own player)
          </button>
        }
      />
      <button onClick={() => { setLoading(false); setError(true); }} className="text-xs text-muted-foreground underline">Playback not working?</button>
      {error && <p role="alert" className="text-xs text-red-400">Stream unavailable: Server 4 did not load <button type="button" className="underline" onClick={() => setAttempt((value) => value + 1)}>Try again</button> or choose Server 2</p>}
    </div>
  );
}

export default function WatchPage() {
  const queryClient = useQueryClient();
  const { adultContentUnlocked } = useAuth();
  const params = useParams<{ id: string }>();
  const [location, setLocation] = useLocation();
  const id = params.id;

  const search = useSearch();
  const episodeFromSearch = () => {
    const value = Number(new URLSearchParams(search).get("ep"));
    return Number.isSafeInteger(value) && value > 0 ? value : 1;
  };
  const [currentEp, setCurrentEp] = useState(episodeFromSearch);

  useEffect(() => {
    setCurrentEp(episodeFromSearch());
  }, [id, search]);
  const [track, setTrack] = useState<"sub" | "dub">(() => readPlayerPreferences().track);
  const [failoverMessage, setFailoverMessage] = useState("");
  const [playerMode, setPlayerMode] = useState<"vidsrc" | "mirudl" | "anifam" | "original" | "anizone">("vidsrc");
  const [chosenTitle, setChosenTitle] = useState<{ watchId: string; title: MiruTitle } | null>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(`watch-title-${id}`) || "null");
      return saved && typeof saved.id === "string" && typeof saved.title === "string" ? { watchId: id, title: saved } : null;
    } catch { return null; }
  });
  const [quality, setQuality] = useState(() => readPlayerPreferences().quality);
  useEffect(() => { savePlayerPreferences({ track, quality }); }, [track, quality]);
  const [downloadDialogEp, setDownloadDialogEp] = useState<number | null>(null);
  useEffect(() => { setDownloadDialogEp(null); }, [id]);
  const [titleChoice, setTitleChoice] = useState<{ provider: MiruTitle; candidates: TitleCandidate[] } | null>(null);
  const [titleChoiceError, setTitleChoiceError] = useState("");
  const [titleChoiceLoading, setTitleChoiceLoading] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [manualSearch, setManualSearch] = useState<{ watchId: string; query: string } | null>(null);

  const { data: anime, isLoading: animeLoading, isError: animeError, refetch: recheckRelease } = useQuery<WikiDetail>({
    queryKey: ["wiki-detail", id],
    queryFn: () => fetchDetails(id),
    staleTime: 10 * 60 * 1000,
    enabled: !!id,
  });

  const isAdult = isAdultTitle(anime);
  const playable = !!anime && canPlayAnime(anime) && (!isAdult || adultContentUnlocked);

  const { data: seasonsData, isLoading: seasonsLoading, isError: seasonsError, refetch: refetchSeasons } = useQuery({
    queryKey: ["anime-seasons", id],
    queryFn: () => fetchAnimeSeasons(Number(id)),
    staleTime: 30 * 60 * 1000,
    enabled: playable,
  });

  const seasons = Array.isArray(seasonsData) ? seasonsData : [];

  const { data: fetchedEpisodes = [], isLoading: episodesLoading } = useQuery<Episode[]>({
    queryKey: ["episodes", anime?.id],
    queryFn: async () => {
      // Jikan (MAL) first — works frontend-only, no backend needed
      if (anime!.malId) {
        try {
          return await fetchJikanEpisodes(anime!.malId);
        } catch {
          // Jikan failed — fall through to VPS
        }
      }
      // VPS fallback
      return fetchEpisodes(anime!.id);
    },
    staleTime: 30 * 60 * 1000,
    enabled: playable,
  });

  const titles = useMemo(() => [anime?.title.english, anime?.title.romaji, anime?.title.native].filter((name): name is string => Boolean(name)), [anime]);
  const vidSrcMediaType: "movie" | "tv" = anime?.format === "MOVIE" || anime?.episodes === 1 ? "movie" : "tv";
  const manualQuery = manualSearch?.watchId === id ? manualSearch.query : "";
  const { data: miruMatches = [], isLoading: matching, isError: matchError, status: matchStatus, isFetching: searching, refetch: retryMatches } = useQuery({
    queryKey: ["mirudl-search", id, manualQuery, titles.join("|")],
    queryFn: ({ signal }) => withServerTimeout((requestSignal) => searchMiruTitles(manualQuery ? [manualQuery] : titles, requestSignal), signal),
    retry: (count, error) => count < 1 && !(error instanceof Error && error.message.includes("took too long")),
    enabled: playable && playerMode === "mirudl" && titles.length > 0,
    staleTime: 10 * 60 * 1000,
  });
  const autoMatch = manualQuery ? null : exactMiruMatch(titles, miruMatches);
  const chosenMiru = chosenTitle?.watchId === id ? chosenTitle.title : autoMatch;
  const downloads = useEpisodeDownloads(id, anime?.title?.display || "Anime", titles, chosenMiru, track, quality);
  function openDownload(ep: number) {
    if (!playable) return;
    setDownloadDialogEp(ep);
    if (!downloads.states[ep]?.busy) void downloads.start(ep);
  }
  function openTitle(provider: MiruTitle, anilistId: number) {
    try { sessionStorage.setItem(`watch-title-${anilistId}`, JSON.stringify(provider)); }
    catch { setTitleChoiceError("Could not save the title selection, please enable session storage and try again"); return; }
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    window.location.assign(`${base}/watch/${anilistId}?ep=1`);
  }
  async function selectTitle(provider: MiruTitle) {
    setTitleChoice(null); setTitleChoiceError(""); setTitleChoiceLoading(true);
    try {
      if (titles.some((name) => normalizeTitle(name) === normalizeTitle(provider.title))) { openTitle(provider, Number(id)); return; }
      const candidates = await searchAnimeTitles(provider.title);
      const matches = exactTitleCandidates(provider.title, candidates);
      if (matches.length === 1) openTitle(provider, matches[0].id);
      else if (candidates.length) setTitleChoice({ provider, candidates });
      else setTitleChoiceError("No matching anime information found, search for another title");
    } catch { setTitleChoiceError("Could not find anime information, please try again"); }
    finally { setTitleChoiceLoading(false); }
  }
  const { data: miruEpisodes = [], isLoading: miruLoading, isError: miruError, status: miruStatus, isFetching: loadingMiruEpisodes, refetch: retryEpisodes } = useQuery({
    queryKey: ["mirudl-episodes", chosenMiru?.id],
    queryFn: ({ signal }) => withServerTimeout((requestSignal) => getMiruEpisodes(chosenMiru!.id, requestSignal), signal),
    retry: (count, error) => count < 1 && !(error instanceof Error && error.message.includes("took too long")),
    enabled: playable && playerMode === "mirudl" && !!chosenMiru,
    staleTime: 10 * 60 * 1000,
  });

  function changeServer(value: "vidsrc" | "mirudl" | "anifam" | "anizone" | "original") {
    setFailoverMessage("");
    if (value === "mirudl") {
      // Clear confirmed failures before re-enabling these queries, otherwise
      // cached error state immediately sends the user back to the embed server.
      void queryClient.resetQueries({ queryKey: ["mirudl-search", id] });
      if (chosenMiru) void queryClient.resetQueries({ queryKey: ["mirudl-episodes", chosenMiru.id] });
    }
    setPlayerMode(value);
  }

  const originalEpisodes = useMemo(() => {
    if (fetchedEpisodes.length > 0) return fetchedEpisodes;
    if (anime?.episodes) {
      return Array.from({ length: anime.episodes }, (_, i) => ({
        number: i + 1,
        title: `Episode ${i + 1}`,
        thumbnail: null,
        filler: false,
        recap: false,
      }));
    }
    return fetchedEpisodes;
  }, [fetchedEpisodes, anime?.episodes]);
  const safeMiruEpisodes = Array.isArray(miruEpisodes) ? miruEpisodes : [];
  const episodes: Episode[] = playerMode === "mirudl"
    ? safeMiruEpisodes.map((ep) => ({ ...ep, thumbnail: null, recap: false }))
    : originalEpisodes;
  const currentMiru = safeMiruEpisodes.filter((ep) => ep.number === currentEp);

  const failover = useCallback((message: string) => {
    if (playerMode !== "mirudl") return;
    setFailoverMessage(`${message} Trying alternate sources`);
    setPlayerMode("anifam");
  }, [playerMode]);

  const lookupFailure = server1Failure({
    active: playable && playerMode === "mirudl",
    searchStatus: matchStatus,
    searching,
    manualSearch: !!manualQuery,
    matchCount: miruMatches.length,
    hasChosenTitle: !!chosenMiru,
    episodesStatus: miruStatus,
    loadingEpisodes: loadingMiruEpisodes,
    matchingEpisodes: currentMiru.length,
  });
  useEffect(() => { if (lookupFailure) failover(lookupFailure); }, [lookupFailure, failover]);
  useEffect(() => { setFailoverMessage(""); }, [id]);

  const currentIndex = useMemo(
    () => episodes.findIndex((e) => e.number === currentEp),
    [episodes, currentEp]
  );

  const currentEpisode = episodes[currentIndex] ?? null;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < episodes.length - 1 && currentIndex !== -1;

  const navigateToEp = useCallback(
    (ep: number) => {
      setCurrentEp(ep);
      const base = location.includes("?") ? location.split("?")[0] : location;
      setLocation(`${base}?ep=${ep}`, { replace: true });
    },
    [location, setLocation]
  );

  const handlePrev = useCallback(() => {
    if (hasPrev) navigateToEp(episodes[currentIndex - 1].number);
  }, [hasPrev, currentIndex, episodes, navigateToEp]);

  const handleNext = useCallback(() => {
    if (hasNext) navigateToEp(episodes[currentIndex + 1].number);
  }, [hasNext, currentIndex, episodes, navigateToEp]);

  useEffect(() => {
    if (!anime || !playable || !currentEp) return;
    try {
      const history = JSON.parse(localStorage.getItem("watch-history") || "{}");
      history[id] = {
        episodeNumber: currentEp,
        animeTitle: anime.title?.display || "Anime",
        animeImage: anime.cover,
        cover: anime.banner || anime.cover,
        genres: anime.genres || [],
        timestamp: Date.now(),
      };
      localStorage.setItem("watch-history", JSON.stringify(history));
      window.dispatchEvent(new Event("animeastral-watch-history-change"));
    } catch { /* ignore */ }
  }, [id, currentEp, anime, playable]);

  if (animeLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (animeError || !anime) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <AlertCircle className="w-10 h-10 text-destructive" />
        <p className="text-muted-foreground">Could not load anime</p>
        <Link href="/" className="text-accent text-sm hover:underline">← Home</Link>
      </div>
    );
  }

  if (isAdult && !adultContentUnlocked) {
    return (
      <div className="min-h-screen bg-background px-4 pt-24 pb-16">
        <AdultContentGate className="mx-auto max-w-3xl rounded-2xl" isAdult>
          <article className="overflow-hidden rounded-2xl border border-border bg-card">
            {anime.banner && <img src={anime.banner} alt="" className="h-48 w-full object-cover" />}
            <div className="flex flex-col gap-5 p-6 sm:flex-row">
              {anime.cover && <img src={anime.cover} alt={anime.title?.display || "Adult title"} className="w-36 rounded-lg object-cover" />}
              <div>
                <h1 className="text-2xl font-bold">{anime.title?.display || "Adult title"}</h1>
                <p className="mt-2 text-sm text-muted-foreground">18+ title{(anime.genres ?? []).length ? ` · ${(anime.genres ?? []).join(" · ")}` : ""}</p>
                <p className="mt-4 text-sm text-muted-foreground">Playback and title details are blurred until you sign in and confirm you are 18 or older</p>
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

  if (!playable) {
    return (
      <div className="min-h-screen bg-background pt-28 pb-20 px-4">
        <div className="max-w-xl mx-auto rounded-xl border border-border bg-card p-6 text-center">
          <h1 className="text-xl font-bold text-foreground">{anime.title?.display || "This title"}</h1>
          <p className="mt-4 text-accent font-semibold">Not available to watch yet</p>
          <p className="mt-2 text-sm text-muted-foreground">Release: {formatReleaseDate(anime.startDate, anime.year)}</p>
          <p className="mt-3 text-sm text-muted-foreground">Playback unlocks after the official release is confirmed, scheduled dates may change</p>
          <button onClick={() => void recheckRelease()} className="block mx-auto mt-4 text-sm text-accent underline">Recheck release status</button>
          <Link href={`/wiki/${anime.id}`} className="inline-block mt-5 text-sm text-accent hover:underline">View title details</Link>
        </div>
      </div>
    );
  }

  const animeTitle = anime.title?.english || anime.title?.romaji || anime.title?.display || "Unknown Anime";

  return (
    <div className="min-h-screen bg-background pt-16 pb-10">
      <div className="max-w-7xl mx-auto px-4 py-2"><AvailabilityBadge state="released" /><p className="text-xs text-muted-foreground mt-1">Official release confirmed, stream availability depends on the episode and source</p></div>
      <Dialog open={downloadDialogEp !== null} onOpenChange={(open) => { if (!open) setDownloadDialogEp(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Download episode {downloadDialogEp}</DialogTitle>
            <DialogDescription>The episode downloads in your browser, keep this page open until it is ready to save</DialogDescription>
          </DialogHeader>
          {downloadDialogEp !== null && (() => {
            const state = downloads.states[downloadDialogEp];
            return <div className="space-y-3 text-sm" role="status" aria-live="polite">
              <p>{state?.busy ? state.progress ? `Downloading: ${state.progress.percent}% (${state.progress.done}/${state.progress.total} segments) · ${formatSpeed(state.progress.bytesPerSecond)}` : "Preparing download..." : state?.message || "Preparing download..."}</p>
              {state?.busy && <><progress className="w-full h-2 accent-accent" value={state.progress?.percent || 0} max={100} /><button type="button" onClick={() => downloads.cancel(downloadDialogEp)} className="rounded-lg border border-border px-3 py-2">Cancel download</button></>}
              <p className="text-xs text-muted-foreground">Your browser saves the file after the video finishes downloading, separate subtitles may not be included</p>
            </div>;
          })()}
        </DialogContent>
      </Dialog>
      <div className="max-w-[1600px] mx-auto px-3 sm:px-4">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 mb-4 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground transition-colors">Home</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link href={`/wiki/${id}`} className="hover:text-foreground transition-colors truncate max-w-xs min-w-0">
            {animeTitle}
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-foreground">
            {(playerMode === "mirudl" ? matching || (!!chosenMiru && miruLoading) : episodesLoading) ? "Loading…" : `Episode ${currentEp}`}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4">
          {/* Left: Player + info */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label htmlFor="watch-source" className="text-muted-foreground">Server</label>
              <select id="watch-source" value={playerMode} onChange={(e) => changeServer(e.target.value as "vidsrc" | "mirudl" | "anifam" | "anizone" | "original")} className="bg-card border border-border rounded-lg px-3 py-2 text-foreground">
                <option value="vidsrc">Server 1 · VidSrc</option><option value="mirudl">Server 2 · MiruDL</option><option value="anifam">Server 3 · Alternate</option><option value="original">Server 4 · MegaPlay</option><option value="anizone">Server 5 · AniZone chain</option>
              </select>
            </div>
            {failoverMessage && <p role="status" className="text-xs text-muted-foreground">{failoverMessage} <button onClick={() => changeServer("mirudl")} className="text-accent underline">Retry Server 2</button></p>}
            {playerMode === "vidsrc" ? (
              <EmbedServerPlayer key={`vidsrc-${id}-${track}`} animeId={id} titles={titles} episodeNumber={currentEp} mediaType={vidSrcMediaType} track={track} onFailure={(message) => { setFailoverMessage(`${message}. Switched to Server 4`); setPlayerMode("original"); }} />
            ) : playerMode === "mirudl" ? (
              <>
                {matching && <p className="text-xs text-muted-foreground">Finding this anime on Server 1...</p>}
                {matchError && <p role="alert" className="text-xs text-red-400">Could not search Server 1 <button onClick={() => retryMatches()} className="underline">Retry</button></p>}
                {!matching && !matchError && !chosenMiru && (
                  <div className="bg-card border border-border rounded-xl p-3 space-y-2">
                    <p className="text-xs text-muted-foreground">Select the matching title on Server 1 to avoid playing the wrong season</p>
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (searchInput.trim()) { setTitleChoice(null); setTitleChoiceError(""); setChosenTitle(null); setManualSearch({ watchId: id, query: searchInput.trim() }); } }}>
                      <input aria-label="Search Server 1 titles" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search Server 1" className="bg-muted border border-border rounded px-2 py-1.5 text-xs text-foreground flex-1 min-w-0" />
                      <button className="bg-accent text-accent-foreground rounded px-3 py-1.5 text-xs">Search</button>
                    </form>
                    {titleChoiceLoading && <p role="status" className="text-xs text-muted-foreground">Finding matching anime information...</p>}
                    {titleChoiceError && <p role="alert" className="text-xs text-red-400">{titleChoiceError}</p>}
                    {titleChoice && <div className="space-y-2"><p className="text-xs text-muted-foreground">Choose the matching anime information for {titleChoice.provider.title}:</p><div className="flex flex-wrap gap-2">{titleChoice.candidates.map((candidate) => <button key={candidate.id} type="button" onClick={() => openTitle(titleChoice.provider, candidate.id)} className="bg-muted border border-border rounded px-2 py-1.5 text-xs hover:border-accent">{candidate.titles[0]} {candidate.format} {candidate.year || ""}</button>)}</div></div>}
                    {miruMatches.length ? <div className="flex flex-wrap gap-2">{miruMatches.slice(0, 20).map((item) => <button key={item.id} disabled={titleChoiceLoading} onClick={() => void selectTitle(item)} className="bg-muted border border-border rounded px-2 py-1.5 text-xs text-foreground hover:border-accent">{item.title}</button>)}</div> : <p className="text-xs text-muted-foreground">No matching titles found, try another name or Server 2</p>}
                  </div>
                )}
                {chosenMiru && <p className="text-xs text-muted-foreground">Server 1: {chosenMiru.title} <button onClick={() => { try { sessionStorage.removeItem(`watch-title-${id}`); } catch { /* optional storage */ } setTitleChoice(null); setTitleChoiceError(""); setChosenTitle(null); setManualSearch({ watchId: id, query: chosenMiru.title }); setSearchInput(chosenMiru.title); }} className="text-accent underline ml-1">Change</button></p>}
                {miruError && <p role="alert" className="text-xs text-red-400">Could not load Server 1 episodes <button onClick={() => retryEpisodes()} className="underline">Retry</button></p>}
                <MiruPlayer key={id} animeId={id} malId={anime.malId} titles={titles} episodeId={currentMiru.length === 1 ? currentMiru[0].id : undefined} episodeNumber={currentEp} title={animeTitle} onPrev={handlePrev} onNext={handleNext} hasPrev={hasPrev} hasNext={hasNext} track={track} onTrackChange={setTrack} onFailure={failover} quality={quality} onQualityChange={setQuality} onDownload={() => openDownload(currentEp)} downloading={!!downloads.states[currentEp]?.busy} onCancelDownload={() => setDownloadDialogEp(currentEp)} />
              </>
            ) : (
              <>
                {playerMode === "anifam" ? <><div className="flex items-center gap-2 text-xs"><label htmlFor="anifam-track">Language</label><select id="anifam-track" value={track} onChange={(e) => setTrack(e.target.value as "sub" | "dub")} className="bg-card border border-border rounded-lg px-3 py-2"><option value="sub">Sub</option><option value="dub">Dub</option></select></div><AniFamFallback key={`${id}-${currentEp}-${track}`} animeId={id} malId={anime.malId} titles={titles} episodeNumber={currentEp} track={track} onFailure={() => { setFailoverMessage("Alternate sources could not be loaded, switched to Server 4"); setPlayerMode("original"); }} /></> : playerMode === "anizone" ? (<AniZonePlayer key={`anizone-${id}-${currentEp}-${track}`} animeId={id} episodeNumber={currentEp} titles={titles} track={track} onFailure={(message) => { setFailoverMessage(`${message}. Switched to Server 4`); setPlayerMode("original"); }} />) : <IFramePlayer anilistId={id} episodeNumber={currentEp} track={track} onTrackChange={setTrack} onUseServer1={() => changeServer("mirudl")} />}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button type="button" onClick={handlePrev} disabled={!hasPrev} className="rounded-lg border border-border bg-card px-3 py-2 disabled:opacity-40">Previous</button>
                  <button type="button" onClick={handleNext} disabled={!hasNext} className="rounded-lg border border-border bg-card px-3 py-2 disabled:opacity-40">Next</button>
                  <span className="text-muted-foreground">Episode {currentEp}{episodes.length ? ` of ${episodes.length}` : ""}</span>
                </div>
                <EpisodeDownload key={`${id}-${currentEp}`} animeId={id} malId={anime.malId} episodeNumber={currentEp} title={animeTitle} titles={titles} />
              </>
            )}

            {Object.keys(downloads.states).length > 0 && <p className="text-xs text-muted-foreground">Downloads use Server 2 and may not include separate subtitles</p>}
            {Object.entries(downloads.states).map(([ep, state]) => <div key={ep} role="status" className="text-xs text-muted-foreground bg-card border border-border rounded-lg p-3 space-y-1">
              <p>Episode {ep}: {state.busy ? state.progress ? `${state.progress.percent}% (${state.progress.done}/${state.progress.total} segments) · ${formatSpeed(state.progress.bytesPerSecond)}` : "Preparing download..." : state.message}</p>
              {state.busy && <><progress className="w-full h-2 accent-accent" value={state.progress?.percent || 0} max={100} /><button type="button" className="underline" onClick={() => downloads.cancel(Number(ep))}>Cancel</button></>}
            </div>)}

            {/* Anime info strip */}
            <div className="flex items-start gap-4 bg-card border border-border rounded-xl p-4">
              {anime.cover && (
                <img
                  src={anime.cover}
                  alt={animeTitle}
                  className="w-14 aspect-[2/3] rounded-lg object-cover border border-border shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <h1 className="text-base font-bold text-foreground leading-tight">{animeTitle}</h1>
                {anime.title?.romaji && anime.title.romaji !== anime.title.display && (
                  <p className="text-xs text-muted-foreground mt-0.5">{anime.title.romaji}</p>
                )}
                {currentEpisode && (
                  <p className="text-sm text-accent mt-1 font-medium">
                    Episode {currentEp}: {currentEpisode.title}
                    {currentEpisode.filler && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 border border-yellow-500/30">
                        Filler
                      </span>
                    )}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-2">
                  {anime.format && <span className="text-xs text-muted-foreground">{anime.format}</span>}
                  {anime.year && <span className="text-xs text-muted-foreground">{anime.year}</span>}
                  {(anime.studios ?? []).length > 0 && (
                    <span className="text-xs text-muted-foreground">{anime.studios[0]}</span>
                  )}
                </div>
                {seasonsLoading ? (
                  <p role="status" className="mt-2 text-xs text-muted-foreground">Loading seasons…</p>
                ) : seasonsError ? (
                  <p role="alert" className="mt-2 text-xs text-muted-foreground">
                    Could not load seasons <button onClick={() => void refetchSeasons()} className="text-accent hover:underline">Try again</button>
                  </p>
                ) : seasons.length > 0 && seasons.some(s => s.id === anime.id) && (
                  <div className="mt-2">
                    <label htmlFor="watch-season" className="block text-xs font-medium text-muted-foreground mb-1">Season</label>
                    <select
                      id="watch-season"
                      value={id}
                      onChange={(e) => setLocation(`/watch/${e.target.value}?ep=1`)}
                      className="w-full max-w-full text-xs bg-muted border border-border rounded px-2 py-1 text-foreground"
                    >
                      {seasons.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}{s.id === anime.id ? " — Current" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="flex flex-col items-end gap-2 shrink-0">
                <Link
                  href={`/wiki/${id}`}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Details
                </Link>
              </div>
            </div>

            {/* Description */}
            {anime.description && (
              <div className="bg-card border border-border rounded-xl p-4">
                <h2 className="text-sm font-bold text-foreground mb-2">Synopsis</h2>
                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-4">
                  {anime.description}
                </p>
              </div>
            )}
          </div>

          {/* Right: Episode list */}
          <div className="h-[500px] lg:h-auto lg:max-h-[calc(100vh-8rem)] lg:sticky lg:top-20">
            {(((playerMode === "mirudl" ? matching || (!!chosenMiru && miruLoading) : episodesLoading)) && episodes.length === 0) ? (
              <div className="h-full bg-card border border-border rounded-lg flex items-center justify-center">
                <div className="text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground mx-auto mb-2" />
                  <p className="text-xs text-muted-foreground">Loading episodes…</p>
                </div>
              </div>
            ) : episodes.length === 0 ? (
              <div className="h-full bg-card border border-border rounded-lg flex items-center justify-center">
                <div className="text-center px-4">
                  <AlertCircle className="w-7 h-7 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No episode list available</p>
                  <p className="text-xs text-muted-foreground mt-1">{playerMode === "mirudl" ? "Choose a matching title or switch to Server 4" : "Use the player controls to navigate"}</p>
                </div>
              </div>
            ) : (
              <EpisodeList
                key={id}
                episodes={episodes}
                currentEp={currentEp}
                animeId={id}
                onSelect={navigateToEp}
                onDownload={openDownload}
                downloading={(ep) => !!downloads.states[ep]?.busy}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
