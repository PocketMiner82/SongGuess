import type { RoomConfigMessage } from "../types/MessageTypes";
import { RoomConfigMessageSchema } from "../schemas/SharedSchemas";
import {
  QUESTION_PADDING_END_TICKS,
  QUESTION_PADDING_SHOW_POINTS_ANIMATION_WAIT_TICKS,
  QUESTION_PADDING_SHOW_POINTS_TICKS,
  QUESTION_PADDING_START_TICKS,
  QUESTION_ROUND_START_TICK,
} from "./ConfigConstants";


export class BaseConfig implements RoomConfigMessage {
  public type: RoomConfigMessage["type"] = "room_config";

  public gameMode: RoomConfigMessage["gameMode"] = "multiple_choice";

  public advancedSongFiltering: boolean = true;

  public endWhenAnswered: boolean = false;

  public allowChangingAnswer: boolean = false;

  public roundsCount: number = 10;

  public timePerQuestion: number = 25;

  public distractionsPreferSameArtist: boolean = true;

  public audioStartPosition: number | null = null;

  public playerPickTimeout: number = 180;

  public multipleChoiceAnswersCount: number = 4;

  constructor(msg?: RoomConfigMessage) {
    if (msg)
      this.applyMessage(msg);
  }

  /**
   * Applys a {@link RoomConfigMessage} to this config instance.
   * @param msg the message to apply.
   * @param _firstInit whether the applied message is the first init after e.g. load of saved state from storage
   */
  public applyMessage(msg: RoomConfigMessage, _firstInit: boolean = false) {
    Object.assign(this, msg);
  }

  /**
   * Constructs a configuration update message.
   *
   * @returns a JSON string of the constructed {@link RoomConfigMessage}
   */
  public toConfigMessage(): RoomConfigMessage {
    const baseKeys = Object.keys(RoomConfigMessageSchema.shape);

    const entries = baseKeys.map(key => [key, this[key as keyof this]]);
    return Object.fromEntries(entries);
  }

  /**
   * The total amount of time a song plays (not just guess time).
   */
  public getAudioPlayTime(): number {
    return this.timePerQuestion + QUESTION_PADDING_END_TICKS;
  }

  /**
   * The tick count when a question song was picked.
   */
  public getQuestionPickedSongTick(): number {
    return QUESTION_ROUND_START_TICK + this.playerPickTimeout;
  }

  /**
   * The tick count when in answering phase.
   */
  public getQuestionAnsweringTick(): number {
    return this.getQuestionPickedSongTick() + QUESTION_PADDING_START_TICKS;
  }

  /**
   * The tick count when the answer gets revealed.
   */
  public getQuestionShowAnswerTick(): number {
    return this.getQuestionAnsweringTick() + this.timePerQuestion;
  }

  /**
   * The tick count when the points are shown and the music fades out.
   */
  public getQuestionShowPointsTick(): number {
    return this.getQuestionShowAnswerTick() + QUESTION_PADDING_END_TICKS;
  }

  /**
   * The tick count where the animation of points should start.
   */
  public getQuestionShowPointsAnimationTick(): number {
    return this.getQuestionShowPointsTick() + QUESTION_PADDING_SHOW_POINTS_ANIMATION_WAIT_TICKS;
  }

  /**
   * The tick count when a new round shall be started.
   */
  public getQuestionStartNextTick(): number {
    return this.getQuestionShowPointsAnimationTick() + QUESTION_PADDING_SHOW_POINTS_TICKS;
  }
}
