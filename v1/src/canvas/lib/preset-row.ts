// preset-row.ts — T67: the dock's serializable binding. One row joins a target path with a source
// preset, the sensitivity trim, the modulation range and the audio band that feeds it.
// Units: range is signed -1..+1 with 1 = reference; band is Hz.
import type { DancingScope, Modulation } from './modulation.ts'
import type { CellCoord } from './audio.ts'

export type RowReactivity = {
  threshold: number
  attack: number
  release: number
  response: number
  force: number
  curve: 'linear' | 'exp' | 'spring'
}

export const DEFAULT_REACTIVITY: RowReactivity = {
  threshold: 0.12, attack: 0.05, release: 0.22, response: 0.2, force: 0.75, curve: 'linear',
}

export type PresetPath = {
  scene: string
  element: string
  cell?: string
  param: string
}

export type PresetRow = {
  id: string
  path: PresetPath
  scope: 'shape' | 'cells'
  cells: CellCoord[]
  presetId: string
  sensitivity: number   // 0..100
  range: [number, number]
  band: [number, number]
  enabled: boolean
  /** T72: the row owns its reactivity and the parameters it modulates. Empty by default. */
  reactivity: RowReactivity
  modulations: Modulation[]
  effectScope?: DancingScope
  /** V1 dock stash for advanced-link diamonds: unlinked values wait here. */
  savedAdvanced?: { range?: [number, number]; band?: [number, number]; motion?: string; direction?: string; edge?: string }
}

export const DEFAULT_BAND: [number, number] = [20, 20000]
export const DEFAULT_RANGE: [number, number] = [1, 0.55]

const unit = (n: number, lo: number, hi: number): number =>
  Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo

export const clampBand = (band: [number, number]): [number, number] => {
  const lo = unit(band[0], 20, 20000)
  const hi = unit(band[1], 20, 20000)
  return hi < lo ? [hi, lo] : [lo, hi]
}

export const clampRange = (range: [number, number]): [number, number] => [
  unit(range[0], -1, 1),
  unit(range[1], -1, 1),
]

/** T73: the row name is the React-to path: `Grid / Whole Shape` or `Grid / Cell 3·5`. */
export const pathLabel = (path: PresetPath): string =>
  `${path.scene} / ${path.cell ?? path.element}`

/** The single parameter chosen for a row, shown in the React to column. */
export const rowTarget = (row: PresetRow): string | null => {
  const t = row.modulations[0]?.target
  return typeof t === 'string' ? t : null
}

export const rowEffectParam = (row: PresetRow): 'radius' | 'grain' | 'speed' | 'response' | null => {
  const t = row.modulations[0]?.target
  const p = typeof t === 'string' ? null : t?.param
  return p === 'radius' || p === 'grain' || p === 'speed' || p === 'response' ? p : null
}

/** Stable key for uniqueness across property and effect targets. */
const normalizeTargetKey = (target: string): string => target === 'cell.offset' ? 'cell.offsetX' : target

export const rowTargetKey = (row: PresetRow): string | null => {
  const t = row.modulations[0]?.target
  return typeof t === 'string' ? normalizeTargetKey(t) : t ? `${t.effect}.${t.param}` : null
}

/** One parameter belongs to one modulation preset; the same audio preset may serve many rows. */
export const targetTaken = (rows: readonly PresetRow[], rowId: string, target: string): boolean =>
  rows.some((r) => r.id !== rowId && rowTargetKey(r) === normalizeTargetKey(target))

/** Toggle one cell in a row-owned group; coordinates are copied so the caller cannot alias the row. */
export const toggleRowCell = (cells: readonly CellCoord[], cell: CellCoord): CellCoord[] => {
  const exists = cells.some((c) => c.x === cell.x && c.y === cell.y)
  const next = exists ? cells.filter((c) => c.x !== cell.x || c.y !== cell.y) : [...cells, { x: cell.x, y: cell.y }]
  return next.map((c) => ({ ...c }))
}

export const rowTargetLabel = (row: PresetRow): string => row.scope === 'shape'
  ? 'Whole Shape'
  : row.cells.length > 0 ? `Cells (${row.cells.length})` : 'Cells'

const TARGETS: Record<string, string> = {
  Size: 'cell.size', Scale: 'cell.size', Padding: 'cell.padding',
  Offset: 'cell.offsetX', 'Line width': 'grid.lineWidth',
  Rotation: 'cell.rotation', Opacity: 'cell.opacity',
}

/** The dock row's parameter label maps to a real modulation target; unknown labels rest on size. */
export const targetForPath = (path: PresetPath): string => TARGETS[path.param] ?? 'cell.size'

export const makePresetRow = (
  id: string,
  path: PresetPath,
  presetId: string,
  overrides: Partial<Omit<PresetRow, 'id' | 'path' | 'presetId'>> = {},
): PresetRow => ({
  id,
  path,
  scope: overrides.scope ?? 'shape',
  cells: overrides.cells ?? [],
  presetId,
  sensitivity: unit(overrides.sensitivity ?? 72, 0, 100),
  range: clampRange(overrides.range ?? DEFAULT_RANGE),
  band: clampBand(overrides.band ?? DEFAULT_BAND),
  enabled: overrides.enabled ?? true,
  reactivity: { ...DEFAULT_REACTIVITY, ...(overrides.reactivity ?? {}) },
  modulations: overrides.modulations ?? [],
  effectScope: overrides.effectScope,
})

export const validatePresetRow = (row: PresetRow): string[] => {
  const problems: string[] = []
  if (!row.path.scene.trim()) problems.push('missing scene')
  if (!row.path.element.trim()) problems.push('missing element')
  if (!row.path.param.trim()) problems.push('missing parameter')
  if (!row.presetId.trim()) problems.push('missing source preset')
  if (row.sensitivity < 0 || row.sensitivity > 100) problems.push('sensitivity outside 0..100')
  const outside = (value: number, lo: number, hi: number) => !Number.isFinite(value) || value < lo || value > hi
  if (outside(row.reactivity.threshold, 0, 1)) problems.push('threshold outside 0..1')
  if (outside(row.reactivity.attack, 0, 0.5)) problems.push('attack outside 0..0.5')
  if (outside(row.reactivity.release, 0, 0.5)) problems.push('release outside 0..0.5')
  if (outside(row.reactivity.response, 0, 1)) problems.push('response outside 0..1')
  if (outside(row.reactivity.force, 0, 1)) problems.push('force outside 0..1')
  if (!['linear', 'exp', 'spring'].includes(row.reactivity.curve)) problems.push('unknown reactivity curve')
  const [blo, bhi] = row.band
  if (blo < 20 || bhi > 20000 || blo > bhi) problems.push('band outside 20..20000')
  const [s, p] = row.range
  if (s < -1 || s > 1 || p < -1 || p > 1) problems.push('range outside -1..+1')
  return problems
}
