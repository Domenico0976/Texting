// param-range.ts - T198: the range logic every parameter control shares.
// unipolar 0..n      the fill starts at the minimum
// bipolar  -n..n     zero is the origin: the fill grows from the centre, left for negative, right for positive
// span     [lo, hi]  two knobs: the band between them, order-agnostic

export type ParamRange = { min: number; max: number }
export type RangeKind = 'unipolar' | 'bipolar'

/** The kind a min/max pair implies: only a range that crosses zero is bipolar. */
export const rangeKindOf = (min: number, max: number): RangeKind =>
  min < 0 && max > 0 ? 'bipolar' : 'unipolar'

export const clampParam = (value: number, min: number, max: number): number =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min

/** 0..100 position of a value on the track. */
export const fillPercent = (value: number, min: number, max: number): number =>
  max > min ? clampParam(((value - min) / (max - min)) * 100, 0, 100) : 0

/** Where the fill starts: the zero crossing of a bipolar range, the minimum otherwise. */
export const fillOrigin = (min: number, max: number): number =>
  rangeKindOf(min, max) === 'bipolar' ? 0 : min

/** Fill band [from, to] in percent for one value, drawn from the origin. */
export const fillBand = (value: number, min: number, max: number): [number, number] => {
  const a = fillPercent(fillOrigin(min, max), min, max)
  const b = fillPercent(clampParam(value, min, max), min, max)
  return [Math.min(a, b), Math.max(a, b)]
}

/** Dual knob span: the [lo, hi] band in percent, order-agnostic. */
export const spanBand = (lo: number, hi: number, min: number, max: number): [number, number] => {
  const a = fillPercent(lo, min, max)
  const b = fillPercent(hi, min, max)
  return [Math.min(a, b), Math.max(a, b)]
}

/** Keep a dual range ordered and inside the track (the knobs may cross while dragging). */
export const clampSpan = (lo: number, hi: number, min: number, max: number): [number, number] => {
  const a = clampParam(lo, min, max)
  const b = clampParam(hi, min, max)
  return a <= b ? [a, b] : [b, a]
}

/** One step of a value, snapped to the step and clamped (arrows / steppers). */
export const stepParam = (value: number, min: number, max: number, step: number, dir: 1 | -1): number => {
  const s = step > 0 ? step : 1
  const snapped = Math.round((value + dir * s) / s) * s
  return clampParam(Number(snapped.toFixed(6)), min, max)
}
