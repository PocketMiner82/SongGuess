import type { Playlist } from "../../types/MessageTypes";
import type { AudioPlayer } from "../hooks/audio/AudioPlayerHook";
import type { PlayerPickSongDialogProps } from "./modal/audio/PlayerPickSongDialogProps.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import { useModalWindow } from "react-modal-global";
import { albumRegex, artistRegex, songRegex } from "../../schemas/ValidationRegexes";
import { QUESTION_PADDING_TICKS } from "../../shared/ConfigConstants";
import { getPlaylistByURL, performSearch } from "../../shared/Utils";
import { useAudioPlayerContext } from "../hooks/audio/AudioPlayerContext";
import { useControllerContext } from "../hooks/RoomControllerHooks";
import { useRoomControllerMessageTypeListener } from "../hooks/RoomControllerListenerHooks";
import { Modal } from "../Modal";
import { Button } from "./Button";
import { PlayerPickSongDialog } from "./modal/audio/PlayerPickSongDialog";
import { PlaylistCard } from "./PlaylistCard";

/**
 * The current status of the search operation.
 */
type SearchStatus = "idle" | "loading" | "error" | "success";


function StatusIcon({ searchStatus }: { searchStatus: SearchStatus }) {
  switch (searchStatus) {
    case "loading":
      return <span className="material-symbols-outlined animate-spin text-gray-500">progress_activity</span>;
    case "error":
      return <span className="material-symbols-outlined text-error">error</span>;
    case "success":
      return <span className="material-symbols-outlined text-success">check_circle</span>;
    case "idle":
      return undefined;
  }
}


/**
 * Props for the SearchMusicDialog component.
 */
export interface SearchMusicComponentProps {
  // should return true when the playlist add was sent successfully
  onPlaylistSelected: (playlist: Playlist, audioStartPos: number) => Promise<boolean>;
  onSuccess?: () => void;
  /**
   * When true, only shows songs in the search (player picks mode).
   * Removes the Select button from playlist cards and enables card clicking.
   * Will also open a dialog on card click to review selected song.
   */
  playerPicksMode?: boolean;
}

/**
 * A util dialog for searching Apple Music content by URL or search term.
 * Supports searching for songs, albums, and artists.
 */
export function SearchMusicComponent({
  playerPicksMode = false,
  onPlaylistSelected,
  onSuccess,
}: SearchMusicComponentProps) {
  const controller = useControllerContext();
  const { player } = useAudioPlayerContext();

  const searchResultsListRef = useRef<HTMLUListElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchStatus, setSearchStatus] = useState<SearchStatus>("idle");
  const [searchResults, setSearchResults] = useState<Playlist[]>([]);
  const [addedIndices, setAddedIndices] = useState<Set<number>>(() => new Set());

  useRoomControllerMessageTypeListener(controller, "room_config");

  try {
    const modal = useModalWindow();

    // Subscribe to modal close once via useEffect so we don't accumulate
    // pause() listeners on every render. it is okay that this is called conditionally here
    // eslint-disable-next-line react/rules-of-hooks
    useEffect(() => {
      if (!modal) {
        return;
      }
      return modal.on("close", () => {
        player.howler?.pause();
      });
    }, [modal, player]);
  } catch {}


  const getAudioState = useCallback((playlist: Playlist): AudioPlayer["state"] | undefined => {
    if (playlist.songs.length === 1 && playlist.songs[0].audioURL === player.audioURL) {
      return player.state;
    } else if (playlist.songs.length === 1) {
      return "not_playing";
    }

    return undefined;
  }, [player.audioURL, player.state]);

  const isValidURL = (playerPicksMode
    ? songRegex.test(searchQuery)
    : artistRegex.test(searchQuery)
      || albumRegex.test(searchQuery)
      || songRegex.test(searchQuery)
  );

  const handleSearch = async () => {
    const query = searchQuery.trim();

    if (!query || searchStatus === "loading") {
      return;
    }

    if (playerPicksMode
      ? songRegex.test(query)
      : (artistRegex.test(query) || albumRegex.test(query) || songRegex.test(query))) {
      setSearchStatus("loading");
      const playlist = await getPlaylistByURL(query);

      if (!playlist) {
        setSearchStatus("error");
        return;
      }

      if (await onPlaylistSelected(playlist, controller.config.audioStartPosition ?? 0)) {
        setSearchStatus("success");
        onSuccess?.();
      } else {
        setSearchStatus("error");
      }
      return;
    }

    setSearchStatus("loading");

    const items = await performSearch(query, playerPicksMode);
    setSearchResults(items);

    setAddedIndices(new Set());
    setSearchStatus(items.length === 0
      ? "error"
      : "idle");
    searchResultsListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    player.howler?.pause();
  };

  const handleSelectResult = useCallback(async (playlist: Playlist, index: number, audioStartPos?: number) => {
    const hrefURL = playlist.hrefURL;

    setSearchStatus("loading");

    if (playlist.songs.length === 0) {
      // assume playlist is Apple Music album/artist if songs entry is empty.
      const fetchedPlaylist = await getPlaylistByURL(hrefURL);

      if (!fetchedPlaylist) {
        setSearchStatus("error");
        return;
      }

      playlist = fetchedPlaylist;
    }

    setAddedIndices(prev => new Set([...prev, index]));

    if (await onPlaylistSelected(playlist, audioStartPos ?? 0)) {
      setSearchStatus("success");
      onSuccess?.();
    } else {
      setSearchStatus("error");
      setAddedIndices((prev) => {
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }
  }, [onPlaylistSelected, onSuccess]);

  const handlePlayPause = useCallback(async (playlist: Playlist, idx: number) => {
    if (playlist.songs.length !== 1) {
      return;
    }
    const audioURL = playlist.songs[0].audioURL;

    if (player.audioURL !== audioURL || player.state !== "playing") {
      await player.load(audioURL);
      await player.playWithPositionAndFade(controller.config.audioStartPosition ?? 0, controller.config.timePerQuestion + QUESTION_PADDING_TICKS);

      if (playerPicksMode) {
        Modal.open(PlayerPickSongDialog, {
          playlist,
          onSubmit: async (audioStartPos: number) => {
            await handleSelectResult(playlist, idx, audioStartPos);
          },
        } satisfies PlayerPickSongDialogProps);
      }
    } else {
      player.howler?.pause();
    }
  }, [
    controller.config.audioStartPosition,
    controller.config.timePerQuestion,
    handleSelectResult,
    player,
    playerPicksMode,
  ]);

  return (
    <div className="flex flex-col min-h-0 w-full">
      <div className="flex items-center gap-2 mb-2">
        <div className="relative flex-1">
          <label htmlFor="music-search-input" className="sr-only">{playerPicksMode ? "Search for a song" : "Search Apple Music"}</label>
          <input
            id="music-search-input"
            type="search"
            autoComplete="off"
            autoFocus={true}
            placeholder={playerPicksMode ? "Search for a song…" : "Enter apple music URL or search term"}
            className={`w-full outline-0 border-b-2 pb-1 pr-10 ${
              searchQuery && searchQuery.startsWith("https://") && !isValidURL
                ? "focus:border-error"
                : "border-gray-500 focus:border-secondary"
            }`}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (searchStatus === "error" || searchStatus === "success")
                setSearchStatus("idle");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                // noinspection JSIgnoredPromiseFromCall
                handleSearch();
              }
            }}
          />
          <div className="absolute right-2 bottom-2 flex items-center">
            <StatusIcon searchStatus={searchStatus} />
          </div>
        </div>
        <Button
          type="button"
          onClick={handleSearch}
          disabled={!searchQuery.trim() || searchStatus === "loading"}
          className="min-w-16"
          aria-label="Search"
        >
          <span className="material-symbols-outlined" aria-hidden="true">search</span>
        </Button>
      </div>

      {searchResults.length > 0 && (
        <ul ref={searchResultsListRef} className="mt-4 overflow-y-auto flex-1 -mx-2 px-2 space-y-2">
          {searchResults.map((playlist, idx) => (
            <PlaylistCard
              key={playlist.hrefURL}
              title={playlist.name}
              subtitle={playlist.subtitle}
              coverURL={playlist.cover}
              hrefURL={playlist.hrefURL}
              onPlayPause={() => handlePlayPause(playlist, idx)}
              audioState={getAudioState(playlist)}
              hidePlayPause={playerPicksMode}
              onCardClick={() => handlePlayPause(playlist, idx)}
              disabled={searchStatus === "loading" || addedIndices.has(idx)}
            >
              {playerPicksMode
                ? undefined
                : (
                    <Button
                      onClick={() => handleSelectResult(playlist, idx)}
                      disabled={searchStatus === "loading" || addedIndices.has(idx)}
                      className="min-w-20"
                    >
                      Select
                    </Button>
                  )}
            </PlaylistCard>
          ))}
        </ul>
      )}

      {searchStatus === "error" && (
        <div className="mt-2">
          <p className="text-error">
            {searchResults.length === 0 && searchQuery.trim()
              ? "No results found."
              : "Failed to search. Please try again."}
          </p>
        </div>
      )}
    </div>
  );
}
