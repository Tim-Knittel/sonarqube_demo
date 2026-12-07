export type Meter = {
  /** Context window fill, 0-100; null before the first response. */
  context: number | null
  /** 5-hour limit used, 0-100; null off a subscription or before a reading. */
  fiveHour: number | null
  /** 7-day limit used, 0-100. */
  sevenDay: number | null
  /** When the prompt cache expires, in $.clock.now() ms; null when cold/none. */
  cacheExpiresAt: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'prompt-bar': { meter: Meter; now: number; isRewriting: boolean }
  }
}
