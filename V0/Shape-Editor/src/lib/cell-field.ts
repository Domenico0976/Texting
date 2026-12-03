// cell-field.ts — canonical per-cell appearance and junction contract.
// The same registry drives the Cells inspector, React-to targets, resolver and texture packing.
export const CELL_PROPERTIES = {
  size: { label: 'Size', unit: 'cells', min: 0, max: 1.5, default: 1, target: 'cell.size' },
  roundness: { label: 'Roundness', unit: '0..1', min: 0, max: 1, default: 1, target: 'cell.roundness' },
  aspect: { label: 'Aspect', unit: '-1..1', min: -1, max: 1, default: 0, target: 'cell.aspect' },
  rotation: { label: 'Rotation', unit: 'degrees', min: -180, max: 180, default: 0, target: 'cell.rotation' },
  opacity: { label: 'Opacity', unit: '0..1', min: 0, max: 1, default: 1, target: 'cell.opacity' },
  padding: { label: 'Padding', unit: 'cells', min: -0.3, max: 0.3, default: 0, target: 'cell.padding' },
  innerRadius: { label: 'Inner radius', unit: 'cells', min: 0, max: 0.5, default: 0.5, target: 'cell.innerRadius' },
  goopDiameter: { label: 'Goop diameter', unit: '0..1', min: 0, max: 1, default: 0, target: 'cell.goopDiameter' },
  goopForce: { label: 'Goop force', unit: '0..1', min: 0, max: 1, default: 1, target: 'cell.goopForce' },
  goopDecay: { label: 'Goop decay', unit: '0..1', min: 0, max: 1, default: 0.35, target: 'cell.goopDecay' },
  bridgePinch: { label: 'Bridge pinch', unit: '0..1', min: 0, max: 1, default: 0.65, target: 'cell.bridgePinch' },
} as const

export type CellPropertyName = keyof typeof CELL_PROPERTIES
export const CELL_PROPERTY_NAMES = Object.keys(CELL_PROPERTIES) as CellPropertyName[]
export type CellValues = Record<CellPropertyName, number>
export type GlobalCellDefaults = CellValues
/** Accepted only at load boundaries so existing sparse overrides keep their meaning. */
export type LegacyCellPatch = {
  orthoAttraction?: number
  diagAttraction?: number
  attractionRange?: number
}
export type CellOverride = Partial<CellValues> & LegacyCellPatch
export type CellAudioDelta = Partial<CellValues> & LegacyCellPatch
export type CellSeed = { id: number; x: number; y: number; fill: number }
export type EffectiveCell = CellSeed & CellValues

const finite = (value: unknown, fallback: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export const defaultCellGlobals = (): GlobalCellDefaults =>
  Object.fromEntries(CELL_PROPERTY_NAMES.map((name) => [name, CELL_PROPERTIES[name].default])) as GlobalCellDefaults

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
    if (name === 'goopDiameter') return finite(patch.goopDiameter, finite(patch.attractionRange, Number.NaN))
    return finite(patch[name], Number.NaN)
  }
  for (const name of CELL_PROPERTY_NAMES) {
    const property = CELL_PROPERTIES[name]
    const global = finite(globals[name], property.default)
    const patched = legacyBase(override, name)
    const base = patched !== undefined && Number.isFinite(patched) ? patched : global
    const modulated = legacyBase(audio, name)
    const delta = modulated !== undefined && Number.isFinite(modulated) ? modulated : 0
    values[name] = clamp(base + delta, property.min, property.max)
  }
  return values
}

/** Map existing Shape controls into canonical global cell defaults. */
export const cellGlobalsFromControls = (controls: Record<string, unknown>): GlobalCellDefaults => {
  const globals = defaultCellGlobals()
  globals.roundness = clamp(finite(controls.cornerRadius, 1), 0, 1)
  globals.padding = clamp(finite(controls.padding, 0), -0.3, 0.3)
  globals.innerRadius = controls.innerCorners === false ? 0 : clamp(finite(controls.innerRadius, 1) * 0.5, 0, 0.5)
  globals.goopForce = clamp(finite(controls.goopStrength, 1), 0, 1)
  globals.goopDecay = clamp(finite(controls.goopDecay, 0.35), 0, 1)
  globals.bridgePinch = clamp(finite(controls.goopProfile, 0.65), 0, 1)
  globals.goopDiameter = clamp(finite(controls.goop, 0), 0, 1)
  return globals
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
    const values = resolveCellValues(input.globals, input.overrides.get(seed.id), input.audio.get(seed.id))
    out.push({ id: seed.id, x: seed.x, y: seed.y, fill: clamp(finite(seed.fill, 0), 0, 1), ...values })
  }
  return out
}

export type PackedCellFrames = {
  primitive: Float32Array
  junction: Float32Array
  surface: Float32Array
}

export const createPackedCellFrames = (stride = 64): PackedCellFrames => {
  const width = Math.max(1, Math.floor(stride))
  const length = width * width * 4
  return {
    primitive: new Float32Array(length),
    junction: new Float32Array(length),
    surface: new Float32Array(length),
  }
}


/** Pack effective cells into the three nearest-sampled RGBA32F textures from Research 03. */
export const packCellFrames = (cells: readonly EffectiveCell[], stride = 64, target?: PackedCellFrames): PackedCellFrames => {
  const width = Math.max(1, Math.floor(stride))
  const length = width * width * 4
  const buffers = target && target.primitive.length === length && target.junction.length === length && target.surface.length === length
    ? target
    : createPackedCellFrames(width)
  const { primitive, junction, surface } = buffers
  primitive.fill(0); junction.fill(0); surface.fill(0)
  for (const cell of cells) {
    if (!Number.isInteger(cell.x) || !Number.isInteger(cell.y) || cell.x < 0 || cell.y < 0 || cell.x >= width || cell.y >= width) continue
    const o = (cell.y * width + cell.x) * 4
    const size = clamp(finite(cell.size, 1), 0, 1.5)
    const padding = clamp(finite(cell.padding, 0), -0.3, 0.3)
    primitive[o] = size <= 0 ? 0 : clamp(size - 2 * padding, 0, 1.5)
    primitive[o + 1] = clamp(finite(cell.roundness, 1), 0, 1)
    primitive[o + 2] = clamp(finite(cell.aspect, 0), -1, 1)
    primitive[o + 3] = clamp(finite(cell.rotation, 0), -180, 180) * Math.PI / 180
    junction[o] = clamp(finite(cell.goopForce, 1), 0, 1)
    junction[o + 1] = clamp(finite(cell.goopDecay, 0.35), 0, 1)
    junction[o + 2] = clamp(finite(cell.bridgePinch, 0.65), 0, 1)
    junction[o + 3] = clamp(finite(cell.goopDiameter, 0), 0, 1)
    surface[o] = clamp(finite(cell.opacity, 1), 0, 1)
    surface[o + 1] = clamp(finite(cell.innerRadius, 0.5), 0, 0.5)
    surface[o + 2] = 0 // rounded-box v0
    surface[o + 3] = clamp(finite(cell.fill, 0), 0, 1)
  }
  return buffers
}
