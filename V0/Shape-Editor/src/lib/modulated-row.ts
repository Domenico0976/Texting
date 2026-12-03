// modulated-row.ts — pure math for the Figma ModulatedRow: the knob tracks the
// live (base + delta) value clamped to the slider range, the chip prints the
// exact base. The engine never writes the base.

export const clampRange = (n: number, min?: number, max?: number): number => {
  const lo = typeof min === 'number' ? min : Number.NEGATIVE_INFINITY
  const hi = typeof max === 'number' ? max : Number.POSITIVE_INFINITY
  return Math.min(hi, Math.max(lo, n))
}

/** Knob position: live value clamped to the slider range. */
export const liveValue = (base: number, delta: number, min?: number, max?: number): number =>
  clampRange(base + delta, min, max)

/** Drag target: the pointer lands on live, the base follows preserving the offset. */
export const baseFromLive = (live: number, delta: number, min?: number, max?: number): number =>
  clampRange(live - delta, min, max)
