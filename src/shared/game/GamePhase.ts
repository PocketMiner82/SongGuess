export enum GamePhase {
  /**
   * Picking phase, where the question(s) for this round get picked.
   */
  PICKING,

  /**
   * Question first shown phase. This is where audio should be downloaded.
   */
  QUESTION,

  /**
   * Answering phase. This is where audio should start and while in this phase, players can answer.
   */
  ANSWERING,

  /**
   * The phase where the correct answer is shown.
   */
  ANSWER,

  /**
   * The phase where the player view gets fullscreen and the music gets paused.
   */
  PRE_SHOW_POINTS,

  /**
   * The phase where the points get actually shown.
   */
  SHOW_POINTS,

  /**
   * Game phase when the game is not yet initialized. MUST be the last entry.
   */
  NOT_INITIALIZED,
}
