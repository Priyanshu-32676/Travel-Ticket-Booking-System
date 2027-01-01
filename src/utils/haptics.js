// A short touch answer on phones that have one (Android). Never for people who asked for less motion.
const PATTERN = { tap: 8, done: [12, 50, 18], warn: [30, 60, 30] };
export function buzz(kind = 'tap') {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try { navigator.vibrate?.(PATTERN[kind]); } catch { /* not allowed here */ }
}
