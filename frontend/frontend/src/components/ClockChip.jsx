import { useEffect, useState } from "react";
import { formatClock, remainingMs } from "../three/clockMath";

/** Re-renders a few times a second while a clock is running. */
export function useClockNow(clock) {
  const [now, setNow] = useState(() => performance.now());
  const running = Boolean(clock?.running);
  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(id);
  }, [running]);
  return running ? now : performance.now();
}

/** Digital clock for one side. `receivedAt` is the performance.now() when `clock` arrived. */
function ClockChip({ clock, receivedAt, color, label }) {
  const now = useClockNow(clock);
  if (!clock) return null;
  const ms = remainingMs(clock, color, receivedAt, now);
  const running = clock.running === color && now - receivedAt >= (clock.delay_ms || 0);
  const awaiting = clock.awaiting_press === color;
  const classes = ["clock-chip", running ? "clock-chip-running" : "", ms < 30000 ? "clock-chip-low" : "", awaiting ? "clock-chip-awaiting" : ""];
  return (
    <span className={classes.filter(Boolean).join(" ")} aria-label={`${label || color} time ${formatClock(ms)}`}>
      {formatClock(ms)}
    </span>
  );
}

export default ClockChip;
