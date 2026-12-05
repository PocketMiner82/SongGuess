import type { CloseEvent, ErrorEvent } from "partysocket/ws";
import type { CookieGetter, CookieSetter } from "../../types/CookieFunctionTypes";
import type {
  AddPlaylistsMessage,
  AudioControlMessage,
  ChangeUsernameMessage,
  GameState,
  PingMessage,
  PlayerMessage,
  PlayerPicksSongMessage,
  Playlist,
  PlaylistsFile,
  RemovePlaylistMessage,
  ReturnToMessage,
  RoomState,
  SelectAnswerMessage,
  ServerMessage,
  Song,
  StartGameMessage,
  TransferHostMessage,
} from "../../types/MessageTypes";
import type { ListenerCallback } from "../hooks/RoomControllerListenerHooks";
import PartySocket from "partysocket";
import { toast } from "react-toastify";
import { v4 as uuidv4 } from "uuid";
import z from "zod";
import { version } from "../../../package.json";
import { ServerMessageSchema } from "../../schemas/MessageSchemas";
import { BaseConfig } from "../../shared/BaseConfig";
import { AUTO_RECONNECT_WAIT_MS, CLOSE_CODE_WRONG_VERSION } from "../../shared/ConfigConstants";
import { GamePhase } from "../../shared/game/GamePhase";
import { FatalErrorDialog } from "../components/modal/FatalErrorDialog";
import { Modal } from "../Modal";
import { QuestionData } from "./QuestionData";


/**
 * The interval of pinging (ms).
 * The maximum ping time to show is this - 1.
 */
export const PING_INTERVAL = 1000;

/**
 * The timeout after a ping was sent and no answer was received, after which a reconnection is tried.
 */
export const PING_TIMEOUT = 3000;

/**
 * Manages the connection and state of a room.
 */
export class RoomController {
  /**
   * The PartySocket instance used for server communication.
   */
  private socket: PartySocket;

  /**
   * The user's id.
   */
  get userID(): string {
    return this.socket.id;
  }

  /**
   * Whether the WebSocket is currently reconnecting
   */
  reconnecting: boolean = false;

  /**
   * Auto reconnect timeout. If set, then auto reconnect is currently running or failed.
   */
  autoReconnectTimeout: number | null = null;

  /**
   * Listeners that are called whenever the state of the room changes.
   */
  private stateChangeEventListeners: ListenerCallback[] = [];

  private roomState?: RoomState;

  /**
   * The current list of players in the room.
   */
  get players(): Map<string, PlayerMessage> {
    return this.roomState?.players
      ? new Map<string, PlayerMessage>(Object.entries(this.roomState.players))
      : new Map();
  };

  /**
   * The current list of non-spectating player messages of this room.
   */
  get playerMessages(): PlayerMessage[] {
    return Array.from(this.players.values()).filter(p => !p.isSpectator);
  }

  /**
   * The current list of spectating player messages of this room.
   */
  get spectatorPlayerMessages(): PlayerMessage[] {
    return Array.from(this.players.values()).filter(p => p.isSpectator);
  }

  /**
   * The server-assigned uuid of this player.
   */
  get uuid(): string {
    return this.roomState?.uuid ?? "";
  }

  /**
   * The current username of the player.
   */
  get username(): string | undefined {
    return this.players.get(this.uuid)?.username;
  };

  /**
   * Gets the points for the current question or undefined if not available.
   */
  get currentQuestionPoints(): number | undefined {
    return this.players.get(this.uuid)?.answerData?.questionPoints;
  }

  /**
   * Whether the current player is the host of the room.
   */
  get isHost(): boolean {
    return this.players.get(this.uuid)?.isHost ?? false;
  };

  /**
   * The current list of playlists selected for the game.
   */
  playlists: Playlist[] = [];

  /**
   * The current game state.
   */
  get state(): GameState {
    return this.roomState?.state ?? "lobby";
  };

  /**
   * The amount of filtered songs
   */
  filteredSongsCount: number = 0;

  /**
   * The config of this room
   */
  config: BaseConfig = new BaseConfig();

  /**
   * The currently cached ingame data
   */
  questionData: QuestionData = new QuestionData();

  /**
   * The list of songs played in the last round.
   */
  playedSongs: Song[] = [];

  /**
   * The timeout after which a ping is considered lost (triggers reconnect).
   */
  pingTimeout?: number;

  /**
   * The timeout after which a new ping is sent after a pong.
   */
  pingSendTimeout?: number;

  /**
   * The current ping sequence number.
   */
  pingSeq: number = 0;

  /**
   * The last received sequence number by the server.
   */
  pongSeq: number = 0;

  /**
   * The performance.now() timestamp when the last ping was sent.
   */
  pingStart: number = 0;

  /**
   * The current ping in milliseconds.
   */
  currentPingMs: number = -1;

  /**
   * Whether we are just spectating.
   */
  spectator: boolean = true;

  /**
   * Whether this instance is about to be destructed.
   */
  destroying: boolean = false;

  /**
   * Creates a new RoomController instance and initializes the socket connection.
   *
   * @param host the host used when creating the socket connection.
   * @param roomID The ID of the room to connect to.
   * @param getCookies What cookies are currently set.
   * @param setCookies A function to allow updating cookies.
   * @param setIsReady A function called when the connection was opened the first time.
   */
  constructor(
    readonly host: string,
    readonly roomID: string,
    readonly getCookies: CookieGetter,
    readonly setCookies: CookieSetter,
    readonly setIsReady: (ready: boolean) => void,
  ) {
    console.log(`SongGuess client version: ${version}`);

    const cookies = getCookies();

    // generate uuid if not set via cookie
    let id: string;
    if (cookies.userID) {
      id = cookies.userID;
    } else {
      id = uuidv4();
      this.setCookies("userID", id);
    }

    const newUsername = cookies.userName;
    this.socket = new PartySocket({
      host,
      party: "song-guess-server",
      room: roomID,
      maxRetries: 0,
      id,
      // send username if cookie saved
      query: {
        username: newUsername,
        spectator: "true",
        version,
      },
      connectionTimeout: 10000,
    });

    this.socket.addEventListener("message", this.onMessage.bind(this));
    this.socket.addEventListener("open", this.onOpen.bind(this));
    this.socket.addEventListener("close", this.onClose.bind(this));
    this.socket.addEventListener("error", this.onError.bind(this));
  }

  /**
   * Handles the "open" event of the socket connection.
   */
  private onOpen() {
    if (this.destroying) {
      return;
    }

    console.log(`Connected to ${this.socket.room}`);
    if (this.reconnecting && this.autoReconnectTimeout) {
      toast.success("Reconnected successfully!");
    }

    // close any fatal error dialogs that might still be open
    Modal.closeByComponent(FatalErrorDialog);

    this.reconnecting = false;
    this.autoReconnectTimeout = null;

    this.sendPing();
    this.setIsReady(true);
    this.autoReconnectTimeout = null;
  }

  /**
   * Handles the "close" event of the socket connection.
   *
   * @param ev The CloseEvent containing details about the disconnection.
   */
  private onClose(ev: CloseEvent) {
    console.log(`Disconnected from ${this.socket.room} (${ev.code}):`, ev.reason);

    if (this.destroying) {
      return;
    }

    // force hard reload when version is outdated
    if (ev.code === CLOSE_CODE_WRONG_VERSION) {
      Modal.open(FatalErrorDialog, {
        error: "Client outdated, please reload the page.\n\n"
          + "If reloading doesn't work after some waiting, try pressing CTRL+SHIFT+R or CTRL+F5 or delete all cookies and data from this page.",
        forceGet: true,
        closable: false,
      }).then();
      this.setIsReady(false);
    } else if (ev.code >= 4000) {
      Modal.open(FatalErrorDialog, { error: `Disconnected: ${ev.reason || ev.code}`, closable: false }).then();
      this.setIsReady(false);
    } else {
      this.handleAutoReconnect();
    }

    this.cleanup();
  }

  /**
   * Handles the "error" event of the socket connection.
   *
   * @param ev The ErrorEvent containing details about the error.
   */
  private onError(ev: ErrorEvent) {
    if (this.destroying) {
      return;
    }

    console.error(`Disconnected from ${this.socket.room} due to:`, ev);

    this.handleAutoReconnect();

    this.cleanup();
  }

  /**
   * Handles incoming messages from the server.
   *
   * @param ev The MessageEvent containing the server message.
   */
  private onMessage(ev: MessageEvent) {
    if (this.destroying) {
      return;
    }

    // try to parse JSON
    let json: ReturnType<typeof JSON.parse>;
    try {
      json = JSON.parse(ev.data);
    } catch (e) {
      console.debug("Server sent:", ev.data);
      console.error("Server sent invalid JSON:", e);
      return;
    }

    // check if received message is valid
    const result = ServerMessageSchema.safeParse(json);
    if (!result.success) {
      console.debug("Server sent:", json);
      console.error("Server sent invalid data:\n%s", z.prettifyError(result.error));
      return;
    }

    const msg: ServerMessage = result.data;

    // don't log ping/pong
    if (msg.type !== "ping" && msg.type !== "pong")
      console.debug("Server sent:", msg);

    this.handleMessage(msg);
  }

  /**
   * Handles a message sent from the server.
   * @param msg the message the server sent.
   * @private
   */
  private handleMessage(msg: ServerMessage) {
    switch (msg.type) {
      case "pong":
        this.pongSeq = msg.seq;
        this.currentPingMs = this.pingSeq !== this.pongSeq
          ? PING_INTERVAL
          : Math.round(performance.now() - this.pingStart);

        this.runPingSendTimeout();
        break;
      case "confirmation":
        if (msg.error) {
          console.error(`Server reported an error for ${msg.sourceMessage.type}:`, msg.error);
          toast.error(msg.error);
          break;
        } else if (msg.sourceMessage.type === "select_answer") {
          this.questionData.selectedAnswerIndex = msg.sourceMessage.answerIndex;
          this.questionData.selectedAnswer = msg.sourceMessage.answer;
        } else if (msg.sourceMessage.type === "player_pick_song") {
          this.questionData.pickedSong = msg.sourceMessage.song;
        }
        break;
      case "room_state":
        this.roomState = msg;
        if (this.username) {
          this.setCookies("userName", this.username);
        }

        // also reset cached round data when changing to other screens than ingame
        if (this.state !== "ingame") {
          this.questionData = new QuestionData();
        }

        // reset cached songs
        if (this.state !== "results") {
          this.playedSongs = [];
        }
        break;
      case "room_config":
        this.config = new BaseConfig(msg);
        break;
      case "update_playlists":
        this.playlists = msg.playlists ?? this.playlists;
        this.filteredSongsCount = msg.filteredSongsCount;
        break;
      case "round_state":
        if (msg.gamePhase === GamePhase.QUESTION) {
          this.questionData = new QuestionData();
        }
        if (msg.question) {
          this.questionData.audioStartPos = msg.question.startPos;
        }
        this.questionData.roundMsg = msg;
        break;
      case "update_played_songs":
        this.playedSongs = msg.songs;
        break;
      case "progressbar_update":
        this.questionData.progressbarOffset = msg.offset;
        this.questionData.progressbarDuration = msg.duration;
        break;
    }

    // call listeners
    this.callOnStateChange(msg);
  }

  /**
   * (Re)connect to the PartyKit server.
   * @see reconnectWithOptions
   */
  public reconnect() {
    this.reconnectWithOptions(this.username ?? null, this.spectator);
  }

  /**
   * (Re)connect to the PartyKit server with options.
   * @param newUsername if this is null, request a new username when reconnecting.
   * @param spectate whether the player wants to spectate the game.
   */
  public reconnectWithOptions(newUsername: string | null, spectate: boolean = false) {
    console.debug("Reconnecting...");
    this.questionData = new QuestionData();
    this.reconnecting = true;

    this.socket.updateProperties({
      query: {
        username: newUsername ?? undefined,
        spectator: spectate ? "true" : undefined,
        version,
      },
    });

    this.socket.reconnect();
    this.spectator = spectate;
  }

  /**
   * Cleans up resources.
   */
  public cleanup() {
    this.clearPingTimeouts();
  }

  /**
   * Destroys this instance (prevents events (like onClose) to trigger).
   */
  public destroy() {
    this.destroying = true;

    if (this.socket.readyState === WebSocket.CONNECTING || this.socket.readyState === WebSocket.OPEN) {
      this.socket.close();
    }

    this.cleanup();
    this.stateChangeEventListeners = [];
    this.stopAutoReconnect();
  }

  /**
   * Registers a listener that will be called whenever the state of the room changes.
   *
   * @param listener The {@link ListenerCallback} function.
   * @returns A function to unregister the listener.
   */
  public registerOnStateChangeListener(listener: ListenerCallback) {
    this.stateChangeEventListeners.push(listener);
    return () => this.unregisterOnStateChangeListener(listener);
  }

  /**
   * Unregisters a previously registered state change listener.
   * @param listener The {@link ListenerCallback} function.
   */
  public unregisterOnStateChangeListener(listener: ListenerCallback) {
    this.stateChangeEventListeners = this.stateChangeEventListeners.filter(l => l !== listener);
  }

  /**
   * Calls all registered state change listeners.
   *
   * @param msg the received {@link ServerMessage} that caused the state change
   */
  private callOnStateChange(msg: ServerMessage | null) {
    for (const listener of this.stateChangeEventListeners) {
      listener(msg);
    }
  }

  /**
   * Emits a countdown running event to be consumed by the audio player.
   */
  public playCountdownRunning() {
    if (this.destroying) {
      return;
    }

    this.callOnStateChange({
      type: "audio_control",
      action: "play_countdown_running",
    } satisfies AudioControlMessage);
  }

  /**
   * Emits a countdown end event to be consumed by the audio player.
   */
  public playCountdownEnd() {
    if (this.destroying) {
      return;
    }

    this.callOnStateChange({
      type: "audio_control",
      action: "play_countdown_end",
    } satisfies AudioControlMessage);
  }

  /**
   * Handles the auto reconnect timeout waiting. Shows fatal error dialog if auto reconnect fails.
   */
  private handleAutoReconnect() {
    if (!this.reconnecting && !this.autoReconnectTimeout) {
      this.autoReconnectTimeout = window.setTimeout(() => this.reconnect(), AUTO_RECONNECT_WAIT_MS);
      toast.warning("Connection lost. Reconnecting...");
    } else if (this.reconnecting && this.autoReconnectTimeout) {
      this.autoReconnectTimeout = null;
      Modal.open(FatalErrorDialog, { error: "Auto reconnect failed. Please try reloading the page.", closable: false }).then();
      this.setIsReady(false);
    }
  }

  /**
   * Stops the auto reconnecting.
   */
  private stopAutoReconnect() {
    if (this.autoReconnectTimeout) {
      window.clearTimeout(this.autoReconnectTimeout);
      this.autoReconnectTimeout = null;
    }
  }

  /**
   * Starts the ping send timeout which will send the ping after {@link PING_INTERVAL}.
   * @private
   */
  private runPingSendTimeout() {
    if (!this.pingSendTimeout) {
      this.clearPingTimeouts();
      this.pingSendTimeout = window.setTimeout(() => this.sendPing(), PING_INTERVAL);
    }
  }

  /**
   * Stops ping interval if running.
   * @private
   */
  private clearPingTimeouts() {
    if (this.pingTimeout) {
      window.clearInterval(this.pingTimeout);
      this.pingTimeout = undefined;
    }

    if (this.pingSendTimeout) {
      window.clearTimeout(this.pingSendTimeout);
      this.pingSendTimeout = undefined;
    }
  }

  /**
   * Sends a ping with the current sequence number to the server and tracks the start timestamp.
   */
  private sendPing() {
    this.pingStart = performance.now();
    this.socket.send(JSON.stringify({
      type: "ping",
      seq: ++this.pingSeq,
    } satisfies PingMessage));

    this.pingSendTimeout = undefined;

    this.pingTimeout = window.setTimeout(() => {
      this.pingTimeout = undefined;

      // server did not respond fast enough, calling handleMessage will set ping to max
      this.handleMessage({ type: "pong", seq: this.pongSeq });

      // try to reconnect
      this.socket.close();
    }, PING_TIMEOUT);
  }

  /**
   * Updates the username of the current player.
   *
   * @param newName The new username to set.
   */
  public updateUsername(newName: string) {
    const msg: ChangeUsernameMessage = {
      type: "change_username",
      username: newName,
    };
    this.socket.send(JSON.stringify(msg));
  }

  /**
   * Requests a host transfer from the server.
   *
   * @param player The name of the player that should get host.
   */
  public transferHost(player: string) {
    this.socket.send(JSON.stringify({
      type: "transfer_host",
      playerName: player,
    } satisfies TransferHostMessage));
  }

  /**
   * Requests the server to start the game.
   */
  public startGame() {
    const msg: StartGameMessage = {
      type: "start_game",
    };
    this.socket.send(JSON.stringify(msg));
  }

  /**
   * Asks the server to update config.
   */
  public sendConfig() {
    this.socket.send(JSON.stringify(this.config.toConfigMessage()));
  }

  /**
   * Serializes the current collection of playlists into a standardized JSON string.
   */
  public generatePlaylistsFile(): string {
    const data: PlaylistsFile = {
      version: "1.0",
      playlists: this.playlists,
    };
    return JSON.stringify(data, null, 2);
  }

  /**
   * Imports playlists from a validated PlaylistsFile object.
   * @param playlistsFile The validated PlaylistsFile object containing playlist data.
   */
  public importPlaylistsFromFile(playlistsFile: PlaylistsFile) {
    this.addPlaylists(...playlistsFile.playlists);
  }

  /**
   * Sends the selected answer to the server for MultipleChoiceGame.
   * @param answerIndex The index of the selected answer (0-3).
   */
  public selectAnswer(answerIndex: number) {
    this.socket.send(JSON.stringify({
      type: "select_answer",
      answerIndex,
    } satisfies SelectAnswerMessage));
  }

  /**
   * Sends the text answer (song guess) to the server for PlayerPicksGame.
   * @param answer The song name the player guessed.
   */
  public selectAnswerText(answer: string) {
    this.socket.send(JSON.stringify({
      type: "select_answer",
      answer,
    } satisfies SelectAnswerMessage));
  }

  /**
   * Sends the picked song to the server for PlayerPicksGame.
   * @param song The song the player picked.
   * @param startPos The start position for the audio.
   */
  public pickSong(song: Song, startPos: number) {
    this.socket.send(JSON.stringify({
      type: "player_pick_song",
      song,
      startPos,
    } satisfies PlayerPicksSongMessage));
  }

  /**
   * Requests the server to return to the lobby.
   * @param where {@link ReturnToMessage["where"]}
   */
  public returnTo(where: ReturnToMessage["where"]) {
    this.socket.send(JSON.stringify({
      type: "return_to",
      where,
    } satisfies ReturnToMessage));
  }

  /**
   * Requests the server to remove a playlist from the list.
   * @param index the index of the playlist to remove. null to remove all playlists.
   */
  public removePlaylist(index: number | null) {
    const req: RemovePlaylistMessage = {
      type: "remove_playlist",
      index,
    };

    this.socket.send(JSON.stringify(req));
  }

  /**
   * Requests the server to add a playlist
   * @param playlists the playlists to add
   */
  public addPlaylists(...playlists: Playlist[]) {
    const req: AddPlaylistsMessage = {
      type: "add_playlists",
      playlists,
    };
    this.socket.send(JSON.stringify(req));
  }

  /**
   * Whether the current question in player picks was selected by the provided uuid.
   * @param uuid the uuid to check.
   * @returns true if the game mode is player picks and the current round message pickerId matches the provided uuid.
   */
  public checkCurrentQuestionIsByUUID(uuid: string): boolean {
    return this.questionData.roundMsg?.question?.questionType === "player_picks"
      ? uuid === this.questionData.roundMsg?.question?.pickerId
      : false;
  }
}
