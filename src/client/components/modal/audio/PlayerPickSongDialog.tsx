import type { PlayerPickSongDialogProps } from "./PlayerPickSongDialogProps";
import { useEffect } from "react";
import { useModalWindow } from "react-modal-global";
import { useNullableControllerContext } from "../../../hooks/RoomControllerHooks";
import { PlayerPickSongComponent } from "./PlayerPickSongComponent";


export function PlayerPickSongDialog({
  playlist,
  onSubmit,
}: PlayerPickSongDialogProps) {
  const controller = useNullableControllerContext();
  const modal = useModalWindow();

  useEffect(() => {
    if (!controller) {
      console.warn("Cannot use hook useControllerContext outside RoomProvider. "
        + "Ignoring and closing PlayerPickSongDialog...");
      modal.close();
    }
  }, [controller, modal]);

  if (!controller) {
    return null;
  }

  return <PlayerPickSongComponent playlist={playlist} onSubmit={onSubmit} />;
}
