import type { Playlist } from "../../../../types/MessageTypes";


export interface PlayerPickSongDialogProps {
  playlist: Playlist;
  onSubmit: (audioStartPos: number) => Promise<void> | void;
}
