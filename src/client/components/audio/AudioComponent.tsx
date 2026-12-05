import type { ICookieProps } from "../../../types/ICookieProps";
import type { ServerMessage } from "../../../types/MessageTypes";
import { useCallback, useEffect, useRef } from "react";
import { useCookies } from "react-cookie";
import { GamePhase } from "../../../shared/game/GamePhase";
import { useAudioPlayer } from "../../hooks/audio/AudioPlayerHook";
import { useControllerContext } from "../../hooks/RoomControllerHooks";
import { useRoomControllerListener, useRoomControllerMessageTypeListener } from "../../hooks/RoomControllerListenerHooks";
import { AudioControls } from "./AudioControls";

/**
 * Audio component that handles audio playback and controls.
 * Manages audio element, volume control, and responds to server audio control messages.
 */
export function AudioComponent() {
  const controller = useControllerContext();
  const [cookies, setCookie] = useCookies<"audioVolume" | "audioMuted", ICookieProps>(["audioVolume", "audioMuted"]);
  const audioVolume = cookies.audioVolume ?? 0.2;
  const audioMuted = cookies.audioMuted ?? false;

  const mainPlayer = useAudioPlayer(audioVolume, audioMuted);
  const countdownRunningPlayer = useAudioPlayer(audioVolume, audioMuted, "/sounds/countdown_running_1.mp3");
  const countdownDonePlayer = useAudioPlayer(audioVolume, audioMuted, "/sounds/countdown_done_1.mp3");
  const showPointsGoodPlayer = useAudioPlayer(audioVolume, audioMuted, "/sounds/show_points_good_1.wav");
  const showPointsBadPlayer = useAudioPlayer(audioVolume, audioMuted, "/sounds/show_points_bad_1.wav");

  useRoomControllerMessageTypeListener(controller, "round_state");
  useRoomControllerMessageTypeListener(controller, "room_state");

  const previousGamePhaseRef = useRef<GamePhase>(null);

  useEffect(() => {
    let player: Howl | null = null;

    // we dont want to re-run the effect when controller.currentQuestionPoints updates. only when the game phase changes
    if (controller.questionData.roundMsg?.gamePhase === GamePhase.SHOW_POINTS && previousGamePhaseRef.current !== GamePhase.SHOW_POINTS) {
      player = (controller.currentQuestionPoints ?? 0) > 0
        ? showPointsGoodPlayer.howler
        : showPointsBadPlayer.howler;
    }

    if (player) {
      player.seek(0);
      player.play();
    }

    previousGamePhaseRef.current = controller.questionData.roundMsg?.gamePhase ?? null;
  }, [
    controller.currentQuestionPoints,
    controller.questionData.roundMsg?.gamePhase,
    showPointsBadPlayer.howler,
    showPointsGoodPlayer.howler,
  ]);

  useRoomControllerListener(controller, useCallback((msg: ServerMessage | null) => {
    // perform requested action
    if (msg?.type === "audio_control") {
      switch (msg.action) {
        case "load": {
          console.debug("[Audio] load");

          mainPlayer.load(msg.audioURL);
          break;
        }
        case "play": {
          console.debug("[Audio] play");

          const startPosition = controller.config.audioStartPosition === null
            ? controller.questionData.audioStartPos
            : controller.config.audioStartPosition;

          mainPlayer.playWithPositionAndFade(
            startPosition,
            controller.config.getAudioPlayTime(),
            controller.questionData.progressbarOffset,
          );
          break;
        }
        case "pause":
          console.debug("[Audio] pause");

          mainPlayer.pauseWithFade();
          break;
      }
    }

    let player: Howl | null = null;

    if (msg?.type === "audio_control" && msg.action === "play_countdown_running") {
      player = countdownRunningPlayer.howler;
    } else if (msg?.type === "audio_control" && msg.action === "play_countdown_end") {
      player = countdownDonePlayer.howler;
    }

    if (player) {
      player.seek(0);
      player.play();
    }

    return false;
  }, [
    mainPlayer,
    controller.config,
    controller.questionData.audioStartPos,
    controller.questionData.progressbarOffset,
    countdownRunningPlayer.howler,
    countdownDonePlayer.howler,
  ]));

  return (
    <>
      <AudioControls
        muted={cookies.audioMuted ?? false}
        volume={cookies.audioVolume ?? 0.2}
        onMuteChange={() => setCookie("audioMuted", !cookies.audioMuted)}
        onVolumeChange={newVolume => setCookie("audioVolume", newVolume)}
      />
    </>
  );
}
