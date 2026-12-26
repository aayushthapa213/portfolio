/**
 * The chautara's song, "Simali Chaya Ma" by Jeevan Sharma, played through YouTube's own IFrame Player API (the way
 * YouTube permits third-party sites to play a video). Nothing is downloaded or re-hosted, and the player stays visible
 * in the "Now playing" card the whole time it plays. The API script is fetched only when the visitor first comes near
 * the pipal, never on the landing. If the embed fails, `status` becomes 'failed' and the caller falls back to the
 * site's own Resham Firiri loop.
 */
import { create } from "zustand";

export const SONG_VIDEO = {
  id: "F7-8qRgs2Bc",
  title: "Simali Chaya Ma",
  artist: "Jeevan Sharma",
} as const;
const API_SRC = "https://www.youtube.com/iframe_api";
/** Give the embed this long to come up before the site's own tune takes over. */
const READY_MS = 9000;

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  setVolume(v: number): void;
  mute(): void;
  unMute(): void;
  destroy(): void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
}
type ApiLoader = () => Promise<YTNamespace>;

export interface SongCardState {
  /** The card is on screen (the visitor is near and has not closed it). */
  shown: boolean;
  status: "idle" | "loading" | "ready" | "failed";
  /** The card's own mute button. */
  muted: boolean;
  /** Compact pill on a phone; the player stays on screen. */
  collapsed: boolean;
}
export const songCard = create<SongCardState>(() => ({
  shown: false,
  status: "idle",
  muted: false,
  collapsed: false,
}));

function loadApi(): Promise<YTNamespace> {
  const w = window as unknown as {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  };
  if (w.YT?.Player) return Promise.resolve(w.YT);
  return new Promise((resolve, reject) => {
    const previous = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (w.YT?.Player) resolve(w.YT);
      else reject(new Error("no YT"));
    };
    const script = document.createElement("script");
    script.src = API_SRC;
    script.async = true;
    script.onerror = () => reject(new Error("blocked"));
    document.head.appendChild(script);
  });
}

let api: ApiLoader = loadApi;
/** Tests swap the script loader. */
export function setYoutubeLoader(next: ApiLoader | null): void {
  api = next ?? loadApi;
}

let player: YTPlayer | null = null;
let host: HTMLElement | null = null;
let creating = false;
let want = { play: false, volume: 0 };
let closed = false;
/** Something is drawn over the card (the big map). */
let covered = false;
let timer = 0;
let ready = false;

function apply() {
  if (!player || !ready) return;
  try {
    const { muted, collapsed } = songCard.getState();
    if (muted) player.mute();
    else player.unMute();
    player.setVolume(Math.round(want.volume));
    // YouTube's rule: never play while the player is smaller than 200x200 or hidden, so a folded or covered card is paused.
    if (want.play && !muted && !collapsed && !covered) player.playVideo();
    else player.pauseVideo();
  } catch {
    /* the player is going away */
  }
}

function fail() {
  window.clearTimeout(timer);
  teardown();
  songCard.setState({ status: "failed", shown: false });
}

function teardown() {
  ready = false;
  try {
    player?.destroy();
  } catch {
    /* already gone */
  }
  player = null;
  creating = false;
}

function create_() {
  if (player || creating || !host || closed) return;
  creating = true;
  songCard.setState({ status: "loading" });
  timer = window.setTimeout(() => {
    if (!ready) fail();
  }, READY_MS);
  api().then((YT) => {
    if (!creating || !host || closed) {
      creating = false;
      return;
    }
    // The API replaces its target element, so give it a fresh child of the card.
    const target = document.createElement("div");
    host.replaceChildren(target);
    player = new YT.Player(target, {
      width: "100%",
      height: "100%",
      videoId: SONG_VIDEO.id,
      host: "https://www.youtube-nocookie.com",
      playerVars: {
        playsinline: 1,
        rel: 0,
        controls: 1,
        loop: 1,
        playlist: SONG_VIDEO.id,
        origin: window.location.origin,
      },
      events: {
        onReady: () => {
          window.clearTimeout(timer);
          ready = true;
          songCard.setState({ status: "ready" });
          apply();
        },
        // 2 bad id, 5 html5 error, 100 removed, 101/150 embedding disabled.
        onError: fail,
      },
    });
  }, fail);
}

/** The card's player slot. Called with the element on mount and null on unmount. */
export function attachSongHost(el: HTMLElement | null): void {
  host = el;
  if (!el) {
    window.clearTimeout(timer);
    teardown();
    if (songCard.getState().status !== "failed")
      songCard.setState({ status: "idle" });
    return;
  }
  if (want.play || songCard.getState().shown) create_();
}

/**
 * Called from the audio module as the visitor moves. `amount` is 0..1 closeness; `play` is false while Sound or Music
 * is off. Returns true while YouTube is carrying the song, false when the site's own loop should.
 */
export function songNearYoutube(
  amount: number,
  play: boolean,
  ducked: boolean,
): boolean {
  if (amount <= 0) {
    closed = false;
    want = { play: false, volume: 0 };
    if (songCard.getState().shown)
      songCard.setState({ shown: false, collapsed: false });
    apply();
    return false;
  }
  if (songCard.getState().status === "failed") return false;
  if (closed) return true;
  want = { play, volume: amount * 100 * (ducked ? 0.3 : 1) };
  if (!songCard.getState().shown) songCard.setState({ shown: true });
  apply();
  return true;
}

/** Pause for a hidden tab; `resume` plays again if the song is still wanted. */
export function pauseSong(hidden: boolean): void {
  if (!player || !ready) return;
  try {
    if (hidden) player.pauseVideo();
    else apply();
  } catch {
    /* gone */
  }
}

export function muteSong(muted: boolean): void {
  songCard.setState({ muted });
  apply();
}

/** The big map opens over the card, and closes again. */
export function coverSong(next: boolean): void {
  covered = next;
  apply();
}

/** The fold button (phone): folding pauses the song, unfolding resumes it. */
export function foldSong(collapsed: boolean): void {
  songCard.setState({ collapsed });
  apply();
}

/** The close button: stops the song and takes the card away until the visitor leaves and comes back. */
export function closeSong(): void {
  closed = true;
  want = { play: false, volume: 0 };
  window.clearTimeout(timer);
  teardown();
  songCard.setState({
    shown: false,
    status: songCard.getState().status === "failed" ? "failed" : "idle",
    collapsed: false,
  });
}

/** Test and dispose hook: forget everything. */
export function resetSong(): void {
  window.clearTimeout(timer);
  teardown();
  host = null;
  closed = false;
  covered = false;
  want = { play: false, volume: 0 };
  songCard.setState({
    shown: false,
    status: "idle",
    muted: false,
    collapsed: false,
  });
}
