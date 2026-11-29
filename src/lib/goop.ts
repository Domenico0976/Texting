// goop.ts - the CPU contract for the per-cell goop field consumed by the SDF.
// R = goop, G = junction profile, B = union strength. The shader owns the geometry;
// this module owns packing and the shared-value rule so both can be tested without WebGPU.

export const GOOP_MAX = 64

/** T53: a cell connects weakly toward an empty side, fully toward a filled neighbour. */
export const EMPTY_PROPENSITY = 0.45

export type GoopValue = { goop: number; profile: number; strength: number }

const unit = (value: number): number => {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(1, n))
}

const byte = (value: number): number => Math.round(unit(value) * 255)

export const packGoop = (value: GoopValue): [number, number, number] => [
  byte(value.goop),
  byte(value.profile),
  byte(value.strength),
]

export const writeGoopCell = (data: Uint8Array, index: number, value: GoopValue): void => {
  const [goop, profile, strength] = packGoop(value)
  const offset = index * 4
  data[offset] = goop
  data[offset + 1] = profile
  data[offset + 2] = strength
  data[offset + 3] = 255
}

/** Filled neighbours must agree on the junction: the lowest declared goop wins. */
export const sharedGoop = (filled: readonly boolean[], values: readonly number[]): number => {
  let shared = 1
  let found = false
  for (let i = 0; i < filled.length; i++) {
    if (!filled[i]) continue
    found = true
    shared = Math.min(shared, unit(values[i] ?? 0))
  }
  return found ? shared : 0
}

/**
 * T53: directional propensity of a junction, read from the arrival grid (T48).
 * A diagonal only counts as connected when both orthogonal neighbours are filled, so the T-junction
 * keeps its vertical style. The value is bounded to 0..1 and never creates ink by itself.
 */
export const directionalPropensity = (
  dx: number,
  dy: number,
  filled: (x: number, y: number) => boolean,
): number => {
  if (dx === 0 && dy === 0) return 1
  const connected = dx !== 0 && dy !== 0
    ? filled(dx, 0) && filled(0, dy)
    : filled(dx, dy)
  return connected ? 1 : EMPTY_PROPENSITY
}

/** T55: entering the bridge uses attack, leaving it uses release; both are clamped to 0..1. */
export const joinRamp = (attack: number, release: number, entering: boolean): number =>
  entering ? unit(attack) : unit(release)

/** The strongest side profile owns the diamond silhouette; the weakest union strength limits it. */
export const sharedProfile = (filled: readonly boolean[], values: readonly number[]): number => {
  let profile = 0
  for (let i = 0; i < filled.length; i++) if (filled[i]) profile = Math.max(profile, unit(values[i] ?? 0))
  return profile
}

export const sharedStrength = (filled: readonly boolean[], values: readonly number[]): number => {
  let strength = 1
  let found = false
  for (let i = 0; i < filled.length; i++) {
    if (!filled[i]) continue
    found = true
    strength = Math.min(strength, unit(values[i] ?? 0))
  }
  return found ? strength : 0
}
