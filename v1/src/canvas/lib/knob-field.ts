// knob-field.ts — T141: the pure mapping from a source field to one inspector parameter.
// Contract: specs/140-modulazione-knob-first.md §4. The audio never moves the canvas by itself:
// a source emits 0..1, this module turns it into the value of exactly one PropertyPath.
import type { PropertyPath } from './modulation.ts'

export type FieldSource = 'db' | 'band' | 'onset' | 'bpm' | 'snap' | 'lfo'

export type FieldCalibration = {
  /** raw value where the output starts moving */
  floor: number
  /** raw value where the output reaches the top of the range */
  ceiling: number
  /** 1 = linear; >1 pushes the output away from the middle (Sketch Tools S-curve) */
  curve: number
}

export type KnobField = {
  param: PropertyPath
  scope: 'shape' | 'cells'
  source: FieldSource
  /** output span in the parameter's own unit */
  range: [number, number]
  calibration: FieldCalibration
  /** loud -> min instead of loud -> max */
  inverted: boolean
  /** raw values below this are silence */
  gate: number
  enabled: boolean
}

/** Neutral calibration: the raw field maps 1:1 onto the range. Per-source tuning is a product choice. */
export const NEUTRAL_CALIBRATION: FieldCalibration = { floor: 0, ceiling: 1, curve: 1 }

const finite = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value)

const clampBetween = (value: number, lo: number, hi: number): number => {
  const a = Math.min(lo, hi)
  const b = Math.max(lo, hi)
  return value < a ? a : value > b ? b : value
}

/**
 * Normalise the raw field inside [floor, ceiling], then bend it with the S-curve.
 * Symmetric: f(0) = 0, f(0.5) = 0.5, f(1) = 1 for every curve > 0; curve 1 is the identity.
 */
export const shapeField = (raw: number, calibration: FieldCalibration): number => {
  const floor = finite(calibration.floor, NEUTRAL_CALIBRATION.floor)
  const ceiling = finite(calibration.ceiling, NEUTRAL_CALIBRATION.ceiling)
  const curve = finite(calibration.curve, NEUTRAL_CALIBRATION.curve)
  const span = ceiling - floor
  const value = finite(raw, 0)
  const s = span > 1e-6 ? clamp01((value - floor) / span) : value >= floor ? 1 : 0
  if (!(curve > 0) || curve === 1) return s
  return s <= 0.5
    ? 0.5 * Math.pow(2 * s, curve)
    : 1 - 0.5 * Math.pow(2 * (1 - s), curve)
}

/**
 * One field, one parameter. The order is the contract: gate, S-curve, invert, range, clamp.
 * `range[0] === range[1]` is a dead field: it resolves to that value and nothing moves.
 */
export const resolveField = (input: {
  raw: number
  calibration?: FieldCalibration
  inverted?: boolean
  gate?: number
  range: [number, number]
  span: [number, number]
}): number => {
  const low = finite(input.range[0], 0)
  const high = finite(input.range[1], low)
  if (low === high) return clampBetween(low, input.span[0], input.span[1])
  const gate = clamp01(finite(input.gate, 0))
  const raw = finite(input.raw, 0)
  const gated = raw >= gate ? raw : 0
  const shaped = shapeField(gated, input.calibration ?? NEUTRAL_CALIBRATION)
  const normal = input.inverted ? 1 - shaped : shaped
  return clampBetween(low + normal * (high - low), input.span[0], input.span[1])
}

/**
 * D3 migration: a legacy signed depth becomes an absolute output range that starts at the current
 * value and moves by the depth in its own direction. The target is NOT clamped to the span: clamping
 * the endpoint would compress the curve, while the legacy delta only clipped the final value. The
 * resolved value is clamped by `resolveField`, which reproduces the old behaviour exactly.
 */
export const rangeFromDepth = (
  base: number,
  depth: number,
  span: [number, number],
): [number, number] => {
  const start = clampBetween(finite(base, span[0]), span[0], span[1])
  return [start, start + finite(depth, 0)]
}

/** Inverse of `rangeFromDepth`, for the round-trip test and for writing the legacy field back. */
export const depthFromRange = (range: [number, number]): number =>
  finite(range[1], finite(range[0], 0)) - finite(range[0], 0)
