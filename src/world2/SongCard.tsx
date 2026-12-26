import { useCallback, useEffect } from "react";
import {
  attachSongHost,
  closeSong,
  coverSong,
  foldSong,
  muteSong,
  SONG_VIDEO,
  songCard,
} from "./audio/youtube.ts";
import { useUi } from "./runtime.ts";

/**
 * "Now playing at the chautara": the visible YouTube player for the captain's song. YouTube asks that its player is
 * never hidden or tiny while it plays, so the card holds the real embed. It exists only while the visitor is near
 * the pipal and the embed has not failed (then our own loop plays and there is nothing to show).
 */
export function SongCard() {
  const { shown, status, muted, collapsed } = songCard();
  const host = useCallback(
    (el: HTMLDivElement | null) => attachSongHost(el),
    [],
  );
  const map = useUi((s) => s.map);
  useEffect(() => coverSong(map), [map]);
  if (!shown || status === "failed") return null;
  return (
    <aside
      className="w2-song"
      data-collapsed={collapsed}
      aria-label="Now playing at the chautara"
    >
      <div className="w2-song-head">
        <p className="w2-song-now">Now playing at the chautara</p>
        <div className="w2-song-actions">
          <button
            type="button"
            className="w2-song-btn w2-song-fold"
            aria-pressed={collapsed}
            aria-label={collapsed ? "Expand the player" : "Shrink the player"}
            onClick={() => foldSong(!collapsed)}
          >
            {collapsed ? "▴" : "▾"}
          </button>
          <button
            type="button"
            className="w2-song-btn"
            aria-pressed={muted}
            onClick={() => muteSong(!muted)}
          >
            {muted ? "Unmute" : "Mute"}
          </button>
          <button
            type="button"
            className="w2-song-btn"
            aria-label="Close the player"
            onClick={closeSong}
          >
            Close
          </button>
        </div>
      </div>
      <div className="w2-song-player" ref={host} data-status={status} />
      <p className="w2-song-credit">
        {SONG_VIDEO.title} - {SONG_VIDEO.artist}, via YouTube
      </p>
    </aside>
  );
}
