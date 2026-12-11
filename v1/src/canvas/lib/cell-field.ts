// cell-field.ts — canonical per-cell appearance and junction contract.
// The same registry drives the Cells inspector, React-to targets, resolver and texture packing.
import { ELEMENT_IDENTITY, type ElementTransform } from './element-transform.ts'
import { resolveCellTransform } from './cell-override.ts'
import type { MotionView } from './cell-space.ts'
import type { CornerValues } from './corner-radius.ts'
export const CELL_PROPERTIES = {
  size: { label: 'Size', unit: 'cells', min: 0, max: 1.5, default: 1, target: 'cell.size' },
  roundness: { label: 'Roundness', unit: '0..1', min: 0, max: 1, default: 1, target: 'cell.roundness' },
  aspect: { label: 'Aspect', unit: '-1..1', min: -1, max: 1, default: 0, target: 'cell.aspect' },
  rotation: { label: 'Rotation', unit: 'degrees', min: -180, max: 180, default: 0, target: 'cell.rotation' },
  opacity: { label: 'Opacity', unit: '0..1', min: 0, max: 1, default: 1, target: 'cell.opacity' },
  padding: { label: 'Padding', unit: 'cells', min: 0, max: 0.3, default: 0, target: 'cell.padding' },
  innerRadius: { label: 'Inner radius', unit: 'cells', min: 0, max: 0.5, default: 0.5, target: 'cell.innerRadius' },
  // T159: the goop surface is Force + Profile. Per cell only the force survives (0 opts the cell
  // out of the goop); reach, decay and profile are shape-level globals, not per-cell rows.
  goopForce: { label: 'Goop force', unit: '0..1', min: 0, max: 1, default: 1, target: 'cell.goopForce' },
} as const

export type CellPropertyName = keyof typeof CELL_PROPERTIES
export const CELL_PROPERTY_NAMES = Object.keys(CELL_PROPERTIES) as CellPropertyName[]

/** Accepted spellings that map onto a canonical property (legacy names keep their meaning). */
const TARGET_ALIASES: Record<string, CellPropertyName> = {
  'cell.scale': 'size',
  'cell.cornerRadius': 'roundness',
  'cell.orthoAttraction': 'goopForce',
  'cell.diagAttraction': 'goopForce',
}

/** T193: one property, many accepted spellings. Every layer compares the canonical name. */
export const canonicalCellProperty = (target: string): CellPropertyName | null => {
  if (target.startsWith('cell.') && target.slice(5) in CELL_PROPERTIES) return target.slice(5) as CellPropertyName
  return TARGET_ALIASES[target] ?? null
}
export type CellValues = Record<CellPropertyName, number>
/** T159: shape-level junction settings. They ride on every effective cell but are not per-cell rows. */
export type CellGlobalJunction = { goopDiameter: number; goopDecay: number; bridgePinch: number }
/** T200: per-corner factors of the cell roundness (TL TR BR BL, 1 = the shared radius). The audio
 *  modulates the base roundness and every corner scales with it. */
export type CellCornerFactors = CornerValues
export const DEFAULT_CORNER_FACTORS: CornerValues = [1, 1, 1, 1]
export type GlobalCellDefaults = CellValues & CellGlobalJunction & { cornerFactors: CornerValues }
/** Accepted only at load boundaries so existing sparse overrides keep their meaning. */
export type LegacyCellPatch = {
  orthoAttraction?: number
  diagAttraction?: number
}
/** T152: a per-cell base offset, owned by the Cells movement knobs (audio adds on top). */
export type CellBaseMotion = {
  offsetX?: number
  offsetY?: number
  offsetMaskX?: number
  offsetMaskY?: number
}
export type CellMotionPatch = {
  /** absolute cell offset from base, in cells */
  offsetX?: number
  offsetY?: number
  /** 1 when the axis is owned by a Cells row, including an explicit amount 0 */
  offsetMaskX?: number
  offsetMaskY?: number
  /** S3/spec 144: 1 when the axis rolls in the extended domain (loop) instead of exiting */
  offsetWrapX?: number
  offsetWrapY?: number
}
export type CellOverride = Partial<CellValues> & LegacyCellPatch & CellBaseMotion & { cornerFactors?: CornerValues }
export type CellAudioDelta = Partial<CellValues> & LegacyCellPatch & CellMotionPatch & {
  /** T208: absolute values from a range modulation - they replace base + delta */
  absolute?: Partial<CellValues>
}
export type CellSeed = { id: number; x: number; y: number; fill: number }
export type EffectiveCell = CellSeed & CellValues & CellGlobalJunction & CellMotionPatch & { corners: CornerValues }

const finite = (value: unknown, fallback: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export const defaultCellGlobals = (): GlobalCellDefaults => ({
  ...Object.fromEntries(CELL_PROPERTY_NAMES.map((name) => [name, CELL_PROPERTIES[name].default])),
  // T200: no per-corner factor by default: every corner is the shared roundness
  cornerFactors: [...DEFAULT_CORNER_FACTORS] as CornerValues,
  // T159: shape-level junction globals (not per-cell rows)
  goopDiameter: 0,
  goopDecay: 0.35,
  bridgePinch: 0.65,
} as GlobalCellDefaults)

/** Resolve one cell's values. The inspector uses the same path without audio. */
export const resolveCellValues = (
  globals: GlobalCellDefaults,
  override?: CellOverride,
  audio?: CellAudioDelta,
): CellValues => {
  const values = {} as CellValues
  const legacyBase = (patch: CellOverride | CellAudioDelta | undefined, name: CellPropertyName): number | undefined => {
    if (!patch) return undefined
    if (name === 'goopForce') return finite(patch.goopForce, finite(patch.orthoAttraction, finite(patch.diagAttraction, Number.NaN)))
    return finite(patch[name], Number.NaN)
  }
  for (const name of CELL_PROPERTY_NAMES) {
    const property = CELL_PROPERTIES[name]
    const global = finite(globals[name], property.default)
    const patched = legacyBase(override, name)
    const base = patched !== undefined && Number.isFinite(patched) ? patched : global
    const modulated = legacyBase(audio, name)
    const delta = modulated !== undefined && Number.isFinite(modulated) ? modulated : 0
    // T208: a range modulation defines the value itself, not an offset on the base
    const fixed = Number(audio?.absolute?.[name])
    values[name] = Number.isFinite(fixed) && audio?.absolute?.[name] !== undefined
      ? clamp(fixed, property.min, property.max)
      : clamp(base + delta, property.min, property.max)
  }
  return values
}

/** Map existing Shape controls into canonical global cell defaults. */
export const cellGlobalsFromControls = (controls: Record<string, unknown>): GlobalCellDefaults => {
  const globals = defaultCellGlobals()
  // T149: the inspector must read the same globals the canvas resolves. `size`, `rotation` and
  // `opacity` are the per-cell half of the panel's transform rows.
  globals.size = clamp(finite(controls.size, globals.size), 0, 1.5)
  globals.rotation = clamp(finite(controls.rotation, globals.rotation), -180, 180)
  globals.opacity = clamp(finite(controls.opacity, globals.opacity), 0, 1)
  globals.roundness = clamp(finite(controls.cornerRadius, 1), 0, 1)
  globals.padding = clamp(finite(controls.padding, 0), 0, 0.3)
  globals.innerRadius = controls.innerCorners === false ? 0 : clamp(finite(controls.innerRadius, 1) * 0.5, 0, 0.5)
  // T159: `goop` is the goop force (the reach rides on it); decay is internal; the profile knob owns
  // the roundness of the internal corners (the external ones stay with the cell roundness).
  globals.goopForce = 1
  globals.goopDecay = 0.35
  globals.bridgePinch = clamp(finite(controls.goopProfile, 0.65), 0, 1)
  globals.goopDiameter = clamp(finite(controls.goop, 0), 0, 1)
  // T200: per-corner factors of the roundness (1 = every corner is the shared radius)
  const factors = controls.cornerFactors
  globals.cornerFactors = Array.isArray(factors) && factors.length === 4
    ? factors.map((factor) => clamp(finite(factor, 1), 0, 1)) as unknown as CornerValues
    : [...DEFAULT_CORNER_FACTORS] as CornerValues
  return globals
}

/**
 * S3/spec 144: the movement one cell carries - Inspector base plus audio, per axis. This is the
 * single place the mask/wrap precedence is expressed; the packing and the scene registry both
 * consume it, so the ink, the pointer and the layers can never disagree.
 */
export const cellMotionOf = (override?: CellOverride, audio?: CellAudioDelta): MotionView => {
  const maskX = override?.offsetX !== undefined || !!audio?.offsetMaskX
  const maskY = override?.offsetY !== undefined || !!audio?.offsetMaskY
  return {
    dx: (override?.offsetX ?? 0) + (audio?.offsetX ?? 0),
    dy: (override?.offsetY ?? 0) + (audio?.offsetY ?? 0),
    maskX, maskY,
    wrapX: !!audio?.offsetWrapX,
    wrapY: !!audio?.offsetWrapY,
  }
}

/** Resolve global defaults, sparse per-id overrides and per-id audio deltas into effective cells. */
export const resolveCellFrames = (input: {
  globals: GlobalCellDefaults
  overrides: ReadonlyMap<number, CellOverride>
  audio: ReadonlyMap<number, CellAudioDelta>
  cells: readonly CellSeed[]
}): EffectiveCell[] => {
  const out: EffectiveCell[] = []
  for (const seed of input.cells) {
    if (!Number.isInteger(seed.id) || seed.id <= 0 || !Number.isFinite(seed.x) || !Number.isFinite(seed.y)) continue
    const audio = input.audio.get(seed.id)
    const override = input.overrides.get(seed.id)
    const values = resolveCellValues(input.globals, override, audio)
    // T200: the corner factors ride on the resolved roundness, so the audio keeps moving every corner
    const factors = override?.cornerFactors ?? input.globals.cornerFactors ?? DEFAULT_CORNER_FACTORS
    const corners = factors.map((factor) => clamp(values.roundness * finite(factor, 1), 0, 1)) as unknown as CornerValues
    // T152: the movement knob writes a base displacement; an audio movement row adds its delta on
    // top and owns the axis through its mask.
    const motion = cellMotionOf(override, audio)
    out.push({
      id: seed.id, x: seed.x, y: seed.y, fill: clamp(finite(seed.fill, 0), 0, 1), ...values, corners,
      // T159: the shape-level junction globals ride on every effective cell for the packing
      goopDiameter: clamp(finite(input.globals.goopDiameter, 0), 0, 1),
      goopDecay: clamp(finite(input.globals.goopDecay, 0.35), 0, 1),
      bridgePinch: clamp(finite(input.globals.bridgePinch, 0.65), 0, 1),
      offsetX: motion.dx, offsetY: motion.dy,
      offsetMaskX: motion.maskX ? 1 : 0,
      offsetMaskY: motion.maskY ? 1 : 0,
      // S3: only the runtime can roll (loop); an inspector base offset always exits.
      offsetWrapX: motion.wrapX ? 1 : 0,
      offsetWrapY: motion.wrapY ? 1 : 0,
    })
  }
  return out
}

export type PackedCellFrames = {
  primitive: Float32Array
  junction: Float32Array
  surface: Float32Array
  /** per-cell sampling shift that suppresses the element translation for an offset override */
  motion: Float32Array
}

export const createPackedCellFrames = (stride = 64): PackedCellFrames => {
  const width = Math.max(1, Math.floor(stride))
  const length = width * width * 4
  return {
    primitive: new Float32Array(length),
    junction: new Float32Array(length),
    surface: new Float32Array(length),
    motion: new Float32Array(length),
  }
}


/** Pack effective cells into the three nearest-sampled RGBA32F textures from Research 03. */
export const packCellFrames = (
  cells: readonly EffectiveCell[],
  stride = 64,
  target?: PackedCellFrames,
  element: ElementTransform = ELEMENT_IDENTITY,
): PackedCellFrames => {
  const width = Math.max(1, Math.floor(stride))
  const length = width * width * 4
  const buffers = target && target.primitive.length === length && target.junction.length === length && target.surface.length === length && target.motion.length === length
    ? target
    : createPackedCellFrames(width)
  const { primitive, junction, surface, motion } = buffers
  primitive.fill(0); junction.fill(0); surface.fill(0); motion.fill(0)
  for (const cell of cells) {
    if (!Number.isInteger(cell.x) || !Number.isInteger(cell.y) || cell.x < 0 || cell.y < 0 || cell.x >= width || cell.y >= width) continue
    const o = (cell.y * width + cell.x) * 4
    const size = clamp(finite(cell.size, 1), 0, 1.5)
    const padding = clamp(finite(cell.padding, 0), 0, 0.3)
    // T200: the four corner radii. TL keeps the roundness slot; TR/BR/BL ride the free channels of
    // the surface and motion textures (documented here: surface.b, motion.b, motion.a).
    const corners = cell.corners ?? DEFAULT_CORNER_FACTORS
    primitive[o] = size <= 0 ? 0 : clamp(size - 2 * padding, 0, 1.5)
    primitive[o + 1] = clamp(finite(corners[0], 1), 0, 1)
    primitive[o + 2] = clamp(finite(cell.aspect, 0), -1, 1)
    primitive[o + 3] = clamp(finite(cell.rotation, 0), -180, 180) * Math.PI / 180
    junction[o] = clamp(finite(cell.goopForce, 1), 0, 1)
    junction[o + 1] = clamp(finite(cell.goopDecay, 0.35), 0, 1)
    junction[o + 2] = clamp(finite(cell.bridgePinch, 0.65), 0, 1)
    junction[o + 3] = clamp(finite(cell.goopDiameter, 0), 0, 1)
    surface[o] = clamp(finite(cell.opacity, 1), 0, 1)
    surface[o + 1] = clamp(finite(cell.innerRadius, 0.5), 0, 0.5)
    surface[o + 2] = clamp(finite(corners[1], 1), 0, 1)
    surface[o + 3] = clamp(finite(cell.fill, 0), 0, 1)
    // AS-09: a Cells offset row is non-destructive. Instead of moving grid data, the field samples
    // this cell at its own absolute offset and adds back the element translation it must not inherit.
    if (cell.offsetMaskX || cell.offsetMaskY) {
      const resolved = resolveCellTransform(element, {
        offsetX: cell.offsetMaskX ? finite(cell.offsetX, 0) : undefined,
        offsetY: cell.offsetMaskY ? finite(cell.offsetY, 0) : undefined,
        amount: 1,
      })
      motion[o] = resolved.sampleShiftX
      motion[o + 1] = resolved.sampleShiftY
    }
    motion[o + 2] = clamp(finite(corners[2], 1), 0, 1)
    motion[o + 3] = clamp(finite(corners[3], 1), 0, 1)
  }
  return buffers
}
