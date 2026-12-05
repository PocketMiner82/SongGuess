import type { ICookieProps } from "../types/ICookieProps";
import { useState } from "react";
import { useCookies } from "react-cookie";
import { ModalContainer } from "react-modal-global";
import { ConnectingScreen } from "./components/ConnectingScreen";
import { RoomDisplay } from "./components/RoomDisplay";
import { AudioPlayerContext } from "./hooks/audio/AudioPlayerContext";
import { useAudioPlayer } from "./hooks/audio/AudioPlayerHook";
import { RoomContext, useRoomController } from "./hooks/RoomControllerHooks";
import { Modal } from "./Modal";

/**
 * Main application component for the game room.
 * Manages room initialization, routing between game states, and global room providers.
 */
export default function RoomPage() {
  const roomID = new URLSearchParams(window.location.search).get("id") ?? "null";
  const [cookies, setCookie] = useCookies<
    "userID" | "userName" | "audioVolume" | "audioMuted",
    ICookieProps
  >([
    "userID",
    "userName",
    "audioVolume",
    "audioMuted",
  ]);
  const { getController, isReady } = useRoomController(window.location.host, roomID, () => cookies, setCookie);

  const [hasJoined, setHasJoined] = useState(false);

  // Single shared preview player for the whole room. Providing it via context
  // lets any component (including modals rendered through a portal) read the
  // live, reactive playback state exactly as if useAudioPlayer were called
  // directly in that component.
  const player = useAudioPlayer(cookies.audioVolume ?? 0.2, cookies.audioMuted ?? false);

  const controller = getController();

  if (!controller) {
    return <ConnectingScreen roomID={roomID} />;
  }

  // TODO: find better solution for AudioPlayerContext, then move ModalContainer to main.tsx
  return (
    <RoomContext value={controller}>
      <AudioPlayerContext value={{ player, state: player.state }}>
        {
          isReady
            ? <RoomDisplay hasJoined={hasJoined} setHasJoined={setHasJoined} />
            : <ConnectingScreen roomID={roomID} />
        }

        <ModalContainer controller={Modal} />
      </AudioPlayerContext>
    </RoomContext>
  );
}
