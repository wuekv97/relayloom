export interface Polling {
  activeMs: number;
  idleMs: number;
  logRange: number;
}

export function polling(
  local: boolean,
  env: { POLL_MS?: string; IDLE_POLL_MS?: string; LOG_RANGE_BLOCKS?: string },
): Polling {
  const activeMs = Number(env.POLL_MS ?? (local ? 1000 : 3000));
  const idleMs = Number(env.IDLE_POLL_MS ?? activeMs);
  const logRange = Number(env.LOG_RANGE_BLOCKS ?? 500);
  if (!Number.isSafeInteger(activeMs) || activeMs < 1 || activeMs > 2147483647)
    throw Error("POLL_MS must be a positive timer interval");
  if (
    !Number.isSafeInteger(idleMs) ||
    idleMs < activeMs ||
    (env.IDLE_POLL_MS !== undefined && idleMs > 120000)
  )
    throw Error("IDLE_POLL_MS must be between POLL_MS and 120000");
  if (!Number.isSafeInteger(logRange) || logRange < 1 || logRange > 500)
    throw Error("LOG_RANGE_BLOCKS must be between 1 and 500");
  return { activeMs, idleMs, logRange };
}

// A quiet worker may legitimately be asleep for longer than the old heartbeat
// window. Give it the same 30 seconds to complete its next pass after waking.
export function heartbeatWindow(delayMs: number, activeMs: number) {
  return 30000 + (delayMs > activeMs ? delayMs : 0);
}
