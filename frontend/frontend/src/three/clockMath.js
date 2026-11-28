// Chess-clock display maths shared by the 3D clocks, the HUD and the 2D fallback.
// The server sends a snapshot; the browser interpolates between snapshots.

/**
 * Remaining milliseconds for `color` ("w" | "b").
 * `snapshot` is `match.clock` from the API, `receivedAt` the performance.now()
 * timestamp at which it arrived and `now` the current performance.now().
 */
export function remainingMs(snapshot, color, receivedAt, now) {
  if (!snapshot) return 0;
  const stored = color === "w" ? snapshot.white_ms : snapshot.black_ms;
  if (snapshot.running !== color) return Math.max(0, stored);
  const elapsed = Math.max(0, now - receivedAt - (snapshot.delay_ms || 0));
  return Math.max(0, stored - elapsed);
}

/** "9:58", or "0:07.4" in the last ten seconds. */
export function formatClock(ms) {
  const safe = Math.max(0, ms);
  if (safe < 10000) {
    const tenths = Math.floor((safe % 1000) / 100);
    return `0:${String(Math.floor(safe / 1000)).padStart(2, "0")}.${tenths}`;
  }
  const totalSeconds = Math.ceil(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Colour whose time has run out, or null. Only the running side can flag. */
export function flaggedColor(snapshot, receivedAt, now) {
  if (!snapshot || !snapshot.running) return null;
  return remainingMs(snapshot, snapshot.running, receivedAt, now) <= 0 ? snapshot.running : null;
}
