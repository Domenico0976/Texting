// element-anim.ts — T161: the animation layer over the element transform.
//
// Two pure pieces, kept out of the render loop so they are unit-tested:
// - relaxValue: one exponential step of a value toward its target (wrapping the short way);
// - stepDisplayFade: the crossfade bookkeeping of the displayed cells (a re-landed cell fades out
//   at its old position while the new one fades in), so a scale/rotation step never pops.

/** One exponential step. `k` is 1 - exp(-dt/tau). Snaps exactly to the target when close. */
export const relaxValue = (from: number, to: number, k: number, wrap = 0): number => {
  if (!Number.isFinite(from)) return to
  let d = to - from
  if (wrap > 0) d -= Math.round(d / wrap) * wrap
  if (Math.abs(d) < 1e-3) return to
  return from + d * Math.max(0, Math.min(1, k))
}

export type FadeEntry<T> = { cell: T; fade: number }

/**
 * Advance the crossfade: displayed keys rise to 1, keys that left the display decay from their
 * last fade and are dropped below 0.01. At rest every entry is exactly 1, so nothing changes.
 */
export const stepDisplayFade = <T>(
  previous: ReadonlyMap<number, FadeEntry<T>>,
  displayed: ReadonlyMap<number, T>,
  k: number,
): Map<number, FadeEntry<T>> => {
  const step = Math.max(0, Math.min(1, k))
  const next = new Map<number, FadeEntry<T>>()
  for (const [key, cell] of displayed) {
    const prev = previous.get(key)
    next.set(key, { cell, fade: prev ? Math.min(1, prev.fade + step) : step })
  }
  for (const [key, prev] of previous) {
    if (next.has(key)) continue
    const fade = prev.fade - step
    if (fade > 0.01) next.set(key, { cell: prev.cell, fade })
  }
  return next
}
