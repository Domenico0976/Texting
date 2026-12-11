// mod-range.ts - T202: the range-first modulation model.
// A binding no longer adds depth to the base: it defines the [from, to] interval the parameter
// travels, and the audio signal maps into it. Sensitivity is a response percentage of that
// travel; easing shapes the knob movement, and a duration decides how quickly it completes.
// Pure on purpose: the runtime, the Inspector feed and the Reactivity panel all read this.

export type ModRange = { from: number; to: number }
export type ModEasing = 'linear' | 'exp' | 'spring'

const clamp = (value: number, lo: number, hi: number): number =>
  Number.isFinite(value) ? Math.max(lo, Math.min(hi, value)) : lo

/**
 * The range a binding starts with: from the parameter's current position to the farther end of
 * its span (the default position and the parameter type decide the direction).
 */
export const initialRange = (base: number, min: number, max: number): ModRange => {
  const from = clamp(base, min, max)
  const to = Math.abs(max - from) >= Math.abs(from - min) ? max : min
  return { from, to }
}

/** Easing of the normalized signal: linear, exp (fast rise), spring (damped overshoot). */
export const easeSignal = (t: number, easing: ModEasing = 'linear'): number => {
  const x = clamp(t, 0, 1)
  if (easing === 'exp') return 1 - Math.pow(2, -10 * x)
  if (easing === 'spring') return 1 - Math.exp(-6 * x) * Math.cos(6.5 * x)
  return x
}

/**
 * The parameter value for a signal: from + eased(signal) * travel, where the travel is the range
 * extent scaled by the sensitivity (a response percentage, 0 = still, 1 = the whole range).
 */
export const mapRange = (
  signal: number,
  range: ModRange,
  sensitivity = 1,
  easing: ModEasing = 'linear',
): number => {
  const from = Number.isFinite(range.from) ? range.from : 0
  const to = Number.isFinite(range.to) ? range.to : from
  return from + easeSignal(signal, easing) * (to - from) * clamp(sensitivity, 0, 1)
}

/** A range is ordered when read as an interval (the knobs may cross while dragging). */
export const orderedRange = (range: ModRange): [number, number] =>
  range.from <= range.to ? [range.from, range.to] : [range.to, range.from]

/**
 * One smoothing step of the knob toward its mapped value: the duration is the time to ~95% of
 * the travel, the glide adds its own tail on top (both in the same exponential family).
 */
export const advanceKnob = (current: number, target: number, ms: number, dt: number, extraGlideMs = 0): number => {
  if (!Number.isFinite(current)) return target
  const seconds = Math.max(0, dt)
  const tau = (Math.max(0, ms) + Math.max(0, extraGlideMs)) / 3000
  if (tau <= 0 || seconds <= 0) return target
  const k = 1 - Math.exp(-seconds / tau)
  const next = current + (target - current) * k
  return Math.abs(target - next) < 1e-4 ? target : next
}
