// modulation.ts - the two levels of audio modulation as data, plus the composition rule.
//
// Level 1 (parameters): a modulation targets a property the element already has (size, padding,
// offset, line width). The property keeps its base value; the modulation is a delta on top, visible
// in Properties but never written back.
//
// Level 2 (effects): a modulation targets a parameter owned by an effect (`dancing`, `noise`). Those
// parameters belong to the effect, so they never appear in the element's properties.
//
// Rules, fixed with the user:
// - one modulation per target: a second react-to on the same path is a defect, not a stack;
// - composition is a sum, then a clamp: order independent by construction (deltas are sorted by key
//   so floating point addition does not depend on the panel order);
// - the switch (`enabled`) is the only source of truth: a value > 0 does not enable anything.
import type { ModCurve } from './audio'
import type { EdgeMode } from './cell-travel'

export type PropertyPath = 'cell.size' | 'cell.roundness' | 'cell.aspect' | 'cell.padding' | 'cell.offset' | 'cell.offsetX' | 'cell.offsetY' | 'cell.scale' | 'cell.rotation' | 'cell.opacity' | 'cell.cornerRadius' | 'cell.innerRadius' | 'cell.goopDiameter' | 'cell.goopForce' | 'cell.goopDecay' | 'cell.bridgePinch' | 'cell.orthoAttraction' | 'cell.diagAttraction' | 'cell.attractionRange' | 'grid.lineWidth' | 'shape.goop' | 'shape.goopDecay' | 'shape.size' | 'shape.padding' | 'shape.cornerRadius' | 'shape.innerRadius' | 'shape.goopHeight' | 'shape.goopProfile' | 'shape.goopStrength' | 'shape.joinAttack' | 'shape.joinRelease'
export type EffectTarget = { effect: EffectId; param: string }
export type Target = PropertyPath | EffectTarget
export type EffectId = 'dancing' | 'noise'

/** Parameters each effect owns. A target naming anything else is rejected. */
export const EFFECT_PARAMS: Record<EffectId, readonly string[]> = {
  dancing: ['radius', 'grain', 'speed', 'response'],
  noise: ['seed', 'scale', 'warp'],
}

/** Real units for numeric effect parameters. Scope stays manual because it is categorical. */
export const EFFECT_SPAN: Record<string, Record<string, [number, number]>> = {
  dancing: {
    radius: [0.5, 3],
    grain: [0, 1],
    speed: [0.3, 1.6],
    response: [0, 1],
  },
}

/**
 * What a modulation is allowed to move, in the property's own unit. Offsets are overridden at runtime
 * by the grid-derived range (`cell-travel.ts`); the spans here are the fallback the validator uses.
 */
export const PROPERTY_SPAN: Record<PropertyPath, [number, number]> = {
  'cell.size': [0.25, 1.6],
  'cell.roundness': [0, 1],
  'cell.aspect': [-1, 1],
  'cell.goopDiameter': [0, 1],
  'cell.goopForce': [0, 1],
  'cell.goopDecay': [0, 1],
  'cell.orthoAttraction': [0, 1],
  'cell.diagAttraction': [0, 1],
  'cell.bridgePinch': [0, 1],
  'cell.attractionRange': [0, 1],
  'cell.padding': [-2, 4],
  'cell.offset': [-1, 1],
  'cell.offsetX': [-1, 1],
  'cell.offsetY': [-1, 1],
  // ink transform: scale is a shrink fraction (uniform 1 - delta), rotation in degrees, opacity 0..1
  'cell.scale': [0, 1],
  'cell.rotation': [0, 180],
  'cell.opacity': [0, 1],
  // corner radius in cell units: 0..0.5 (0.5 = quarter circle). Magnitude of the rounding reduction:
  // the base is already the ceiling at defaults, so the engine subtracts it (the audio squares the cell).
  'cell.cornerRadius': [0, 0.5],
  // inner radius of the concave fillet between two filled cells, same unit
  'cell.innerRadius': [0, 0.5],
  // shape SDF goop: the inspector value is the base, the modulation adds to it
  'shape.goop': [0, 1],
  'shape.goopDecay': [0, 1],
  // T75: whole-shape size feeds the kinetic grid (U.shapeAmt), not a cell property
  'shape.size': [0, 1],
  // T77: existing shape/inspector knobs. Radii are cell units (0..0.5); padding follows the inspector.
  'shape.padding': [-0.3, 0.3],
  'shape.cornerRadius': [0, 0.5],
  'shape.innerRadius': [0, 0.5],
  'shape.goopHeight': [0, 1],
  'shape.goopProfile': [0, 1],
  'shape.goopStrength': [0, 1],
  // T93: numeric advanced merge knobs, now reachable from React-to
  'shape.joinAttack': [0, 1],
  'shape.joinRelease': [0, 1],
  'grid.lineWidth': [0, 4],
}

export const PROPERTY_PATHS = Object.keys(PROPERTY_SPAN) as PropertyPath[]

/** What the Dancing effect owns. Defaults are today's globals: swapping the owner must not move a pixel. */
export type DancingScope = 'cells' | 'shape' | 'both'
export type DancingParams = {
  /** off by default: the effect is opt-in, it is a modulation level of its own */
  enabled: boolean
  /** radius of the affected band, in cells */
  radius: number
  /** per-cell grain: width jitter, intra-cell wobble, ink density */
  grain: number
  /** rate multiplier for the drift */
  speed: number
  /** final glide of the warp, 0..1 */
  response: number
  /** what the effect is allowed to move */
  scope: DancingScope
}

export const DANCING_DEFAULTS: DancingParams = { enabled: false, radius: 1.5, grain: 0.4, speed: 0.45, response: 0.2, scope: 'both' }

const unit = (v: unknown, fallback: number): number => {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return n < 0 ? 0 : n > 1 ? 1 : n
}

/** Merge the effect's overrides over the defaults and clamp every field into its own range. */
export const dancingOf = (partial?: Partial<DancingParams> | null): DancingParams => {
  const d = partial ?? {}
  const radius = Number.isFinite(Number(d.radius)) ? Math.max(0.5, Math.min(3, Number(d.radius))) : DANCING_DEFAULTS.radius
  const speed = Number.isFinite(Number(d.speed)) ? Math.max(0.3, Math.min(1.6, Number(d.speed))) : DANCING_DEFAULTS.speed
  const scope: DancingScope = d.scope === 'cells' || d.scope === 'shape' || d.scope === 'both' ? d.scope : DANCING_DEFAULTS.scope
  return {
    enabled: d.enabled === true,
    radius,
    grain: unit(d.grain, DANCING_DEFAULTS.grain),
    speed,
    response: unit(d.response, DANCING_DEFAULTS.response),
    scope,
  }
}

export type DancingDelta = Partial<Pick<DancingParams, 'radius' | 'grain' | 'speed' | 'response'>>

const clampNumber = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value))

/** Compose audio deltas over the base Dancing values without touching enabled or scope. */
export const modulateDancing = (base: DancingParams, deltas: DancingDelta): DancingParams => ({
  ...base,
  radius: clampNumber(base.radius + (Number.isFinite(deltas.radius) ? deltas.radius! : 0), 0.5, 3),
  grain: clampNumber(base.grain + (Number.isFinite(deltas.grain) ? deltas.grain! : 0), 0, 1),
  speed: clampNumber(base.speed + (Number.isFinite(deltas.speed) ? deltas.speed! : 0), 0.3, 1.6),
  response: clampNumber(base.response + (Number.isFinite(deltas.response) ? deltas.response! : 0), 0, 1),
})

/** A Dancing modulation contributes in the parameter's own unit, from 0 to the panel ceiling. */
export const deltaForEffect = (target: EffectTarget, amount: number, force: number, ceiling?: number): number => {
  const span = EFFECT_SPAN[target.effect]?.[target.param]
  if (!span) return 0
  const a = Number.isFinite(amount) ? Math.max(0, Math.min(1, amount)) : 0
  const f = Number.isFinite(force) ? Math.max(0, Math.min(1, force)) : 0
  const max = span[1] - span[0]
  const cap = Number.isFinite(Number(ceiling)) ? Math.max(0, Math.min(max, Number(ceiling))) : max
  return a * f * cap
}

/** Reactivity block of one modulation: the chain that turns a band into a value. */
export type ReactivityShape = {
  band?: [number, number]
  /** final smoothing, 0..1 (tau = responseTau) */
  response: number
  /** silent -> peak sizes, 1 = reference */
  range: [number, number]
  /** 0..1, eased before the depth ceiling */
  force: number
  curve: ModCurve
  /** Pulse only: the two-channel mix */
  channels?: { attack: number; sustain: number }
}

/** What moves on a movement parameter. fade/fade+scale remain readable as legacy group aliases. */
export type MoveMotion = 'fade' | 'fade+scale' | 'whole'
export type MoveDirection = 'left' | 'right' | 'up' | 'down'

/** The sign a movement step takes: left/up are negative, right/down positive (the defaults). */
export const moveSign = (axis: 'x' | 'y', direction?: MoveDirection): 1 | -1 =>
  axis === 'x' ? (direction === 'left' ? -1 : 1) : (direction === 'up' ? -1 : 1)

export type Modulation = {
  id: string
  target: Target
  /** preset that feeds it: pulse, bass, db, spectral... */
  source: string
  enabled: boolean
  reactivity: ReactivityShape
  /** panel value: the audio sweeps 0 -> ceiling, in the target's own unit. Absent = the max. */
  ceiling?: number
  /** movement only: the trigger steps are discrete, and this is what happens at the end of the range */
  edge?: EdgeMode
  /** movement only: what moves and how; `whole` translates the entire filled shape */
  motion?: MoveMotion
  /** movement only: the step direction; left/up take the negative sign */
  direction?: MoveDirection
}

export const targetKey = (target: Target): string =>
  typeof target === 'string' ? target : `effect:${target.effect}.${target.param}`

const isProperty = (target: Target): target is PropertyPath => typeof target === 'string'

/** Targets that appear more than once, disabled ones included: two bindings on one path is ambiguous. */
export const duplicateTargets = (mods: Modulation[]): string[] => {
  const count = new Map<string, number>()
  for (const m of mods) count.set(targetKey(m.target), (count.get(targetKey(m.target)) ?? 0) + 1)
  return [...count.entries()].filter(([, n]) => n > 1).map(([key]) => key).sort()
}

/** Everything wrong with a set of modulations, in display order. Empty array means valid. */
export const validateModulations = (mods: Modulation[]): string[] => {
  const problems: string[] = []
  const ids = new Set<string>()
  for (const m of mods) {
    if (!m.id) problems.push('a modulation needs an id')
    if (ids.has(m.id)) problems.push(`duplicate modulation id: ${m.id}`)
    ids.add(m.id)
    const key = targetKey(m.target)
    if (isProperty(m.target)) {
      if (!(m.target in PROPERTY_SPAN)) problems.push(`unknown property: ${m.target}`)
    } else {
      const params = EFFECT_PARAMS[m.target.effect]
      if (!params) problems.push(`unknown effect: ${m.target.effect}`)
      else if (!params.includes(m.target.param)) problems.push(`unknown ${m.target.effect} parameter: ${m.target.param}`)
    }
    const [lo, hi] = isProperty(m.target) ? PROPERTY_SPAN[m.target] : (EFFECT_SPAN[m.target.effect]?.[m.target.param] ?? [0, 1])
    const [silent, peak] = m.reactivity.range
    if (!(silent >= lo - 1e-9 && silent <= hi + 1e-9) || !(peak >= lo - 1e-9 && peak <= hi + 1e-9)) {
      problems.push(`${key}: range ${silent}..${peak} outside ${lo}..${hi}`)
    }
    if (!(m.reactivity.force >= 0 && m.reactivity.force <= 1)) problems.push(`${key}: force outside 0..1`)
    if (!(m.reactivity.response >= 0 && m.reactivity.response <= 1)) problems.push(`${key}: response outside 0..1`)
  }
  for (const dup of duplicateTargets(mods)) problems.push(`two modulations on ${dup}`)
  return problems
}

export type Delta = { key: string; value: number }

/** Build a modulation from the panel fields. The default target is the reference size (`cell.size`). */
export const modulationFromConfig = (
  id: string,
  source: string,
  reactivity: ReactivityShape,
  target: Target = 'cell.size',
  ceiling?: number,
): Modulation => ({ id, target, source, enabled: true, reactivity, ...(ceiling !== undefined ? { ceiling } : {}) })
/**
 * Composition: base + sum of the enabled deltas, clamped to the property's span. Sorting by key is
 * not cosmetic: it makes the floating point result identical whatever order the panel happens to
 * list the modulations in.
 */
export const composeValue = (base: number, deltas: Delta[], min: number, max: number): number => {
  const lo = Math.min(min, max)
  const hi = Math.max(min, max)
  const sum = [...deltas]
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .reduce((total, d) => total + (Number.isFinite(d.value) ? d.value : 0), 0)
  const value = (Number.isFinite(base) ? base : 0) + sum
  return value < lo ? lo : value > hi ? hi : value
}

/** A modulation's contribution, in the target's unit, from a 0..1 amount. */
export const deltaFor = (target: PropertyPath, amount: number, force: number, span?: [number, number]): number => {
  const [lo, hi] = span ?? PROPERTY_SPAN[target]
  const a = Number.isFinite(amount) ? Math.max(0, Math.min(1, amount)) : 0
  const f = Number.isFinite(force) ? Math.max(0, Math.min(1, force)) : 0
  return a * f * (hi - lo)
}

/** A playable ceiling for a fresh modulation: `auto` (the parameter max) is too violent to start from. */
export const DEFAULT_CEILING: Partial<Record<PropertyPath, number>> = {
  'cell.offsetX': 1,
  'cell.offsetY': 1,
  'cell.scale': 0.3,
  'cell.rotation': 180,
  'cell.opacity': 1,
  'cell.cornerRadius': 0.5,
  'cell.innerRadius': 0.3,
  'cell.padding': 0.5,
  'cell.size': 0.45,
  'cell.roundness': 0.5,
  'cell.aspect': 0.5,
  'cell.goopDiameter': 0.5,
  'cell.goopForce': 0.5,
  'cell.goopDecay': 0.5,
  'cell.orthoAttraction': 0.5,
  'cell.diagAttraction': 0.5,
  'cell.bridgePinch': 0.5,
  'cell.attractionRange': 0.5,
  'shape.goop': 0.5,
  'shape.goopDecay': 0.5,
}

const DEFAULT_EFFECT_CEILING: Record<string, number> = {
  'dancing.radius': 0.5,
  'dancing.grain': 0.3,
  'dancing.speed': 0.3,
  'dancing.response': 0.3,
}

export const defaultCeiling = (target: Target): number | undefined =>
  typeof target === 'string' ? DEFAULT_CEILING[target] : DEFAULT_EFFECT_CEILING[`${target.effect}.${target.param}`]

/**
 * The runtime span of a target, from the panel value (the ceiling) and the parameter's own max.
 * The audio sweeps 0 -> ceiling; the ceiling is clamped to the max, never above it. Targets that keep
 * the static span (padding, line width) return undefined.
 */
export const spanFor = (
  target: PropertyPath,
  ceiling: number | undefined,
  maxCells = 0,
): [number, number] | undefined => {
  const cap =
    target === 'cell.offsetX' || target === 'cell.offsetY' ? maxCells
      : target === 'cell.rotation' ? 180
        : target === 'cell.scale' || target === 'cell.opacity' ? 1
          : target === 'cell.cornerRadius' || target === 'cell.innerRadius' ? 0.5
            : target === 'cell.roundness' || target === 'cell.aspect' || target === 'cell.goopDiameter' ||
              target === 'cell.goopForce' || target === 'cell.goopDecay' || target === 'cell.orthoAttraction' ||
              target === 'cell.diagAttraction' || target === 'cell.bridgePinch' || target === 'cell.attractionRange' ? 1
              : target === 'cell.padding' ? 4
              : null
  if (cap === null) return undefined
  const c = Number(ceiling)
  const value = Math.max(0, Math.min(cap, Number.isFinite(c) ? c : cap))
  return [0, value]
}
