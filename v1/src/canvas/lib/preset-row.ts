// preset-row.ts — T67/AS-06: the dock's serializable binding. One row joins a target path with a
// source preset, a signed depth, the response trim and the per-source analysis settings.
// Units: depth is signed in the target's own unit; response/curve are the final trim.
import { PROPERTY_SPAN, type DancingScope, type Modulation, type PropertyPath } from './modulation.ts'
import type { CellCoord } from './audio.ts'
import { clampRowAnalysis, DEFAULT_ROW_ANALYSIS, type RowAnalysis } from './analysis.ts'

export type RowReactivity = {
  response: number
  curve: 'linear' | 'exp' | 'spring'
}

export const DEFAULT_REACTIVITY: RowReactivity = {
  response: 0.2, curve: 'linear',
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
  /** AS-06: signed depth in the target's unit; 0 = no modulation. */
  depth: number
  band: [number, number]
  enabled: boolean
  /** T72: the row owns its reactivity and the parameters it modulates. Empty by default. */
  reactivity: RowReactivity
  /** AS-05/AS-10: source-owned settings; only the selected source shows them. */
  analysis: RowAnalysis
  modulations: Modulation[]
  effectScope?: DancingScope
  /** V1 dock stash for advanced-link diamonds: unlinked values wait here. */
  savedAdvanced?: { band?: [number, number]; motion?: string; direction?: string; edge?: string; addPingPong?: boolean }
}

export const DEFAULT_BAND: [number, number] = [20, 20000]

const unit = (n: number, lo: number, hi: number): number =>
  Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo

export const clampBand = (band: [number, number]): [number, number] => {
  const lo = unit(band[0], 20, 20000)
  const hi = unit(band[1], 20, 20000)
  return hi < lo ? [hi, lo] : [lo, hi]
}

/** Movement targets: the runtime derives their range from the grid, not from the base span. */
const MOVEMENT_TARGETS = new Set([
  'element.offsetX', 'element.offsetY', 'cell.offset', 'cell.offsetX', 'cell.offsetY',
])

/**
 * T153: UI span of the signed depth, in the target's own unit. Derived from `PROPERTY_SPAN`: a delta
 * can move anywhere inside the span, so the negative floor is `-hi` when the span crosses zero,
 * otherwise `lo - hi`. Movement offsets keep the grid-bound range.
 */
export const depthSpanFor = (target: string | null): [number, number] => {
  if (!target) return [-1, 1]
  if (MOVEMENT_TARGETS.has(target)) return [-12, 12]
  const span = PROPERTY_SPAN[target as PropertyPath]
  if (!span) return [-1, 1]
  const [lo, hi] = span
  return [lo < 0 ? -hi : lo - hi, hi]
}

export const clampDepthFor = (target: string | null, depth: number): number => {
  const [lo, hi] = depthSpanFor(target)
  return unit(depth, lo, hi)
}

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

/** One parameter belongs to one modulation preset; the same audio preset may serve many rows.
 *  For Cells, global (`shape`) and group (`cells`) rows are different layers: the group overrides
 *  the global only on its cells. Two rows in the same layer still conflict. */
export const targetTaken = (
  rows: readonly PresetRow[],
  rowId: string,
  target: string,
  scope?: 'shape' | 'cells',
): boolean =>
  rows.some((r) => r.id !== rowId
    && rowTargetKey(r) === normalizeTargetKey(target)
    && (scope === undefined || r.scope === scope))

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
  depth: clampDepthFor(
    typeof overrides.modulations?.[0]?.target === 'string'
      ? overrides.modulations[0].target as string
      : targetForPath(path),
    overrides.depth ?? 0,
  ),
  band: clampBand(overrides.band ?? DEFAULT_BAND),
  enabled: overrides.enabled ?? true,
  reactivity: { ...DEFAULT_REACTIVITY, ...(overrides.reactivity ?? {}) },
  analysis: clampRowAnalysis(overrides.analysis ?? DEFAULT_ROW_ANALYSIS),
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
  if (!Number.isFinite(row.depth)) problems.push('depth is not finite')
  const outside = (value: number, lo: number, hi: number) => !Number.isFinite(value) || value < lo || value > hi
  if (outside(row.reactivity.response, 0, 1)) problems.push('response outside 0..1')
  if (!['linear', 'exp', 'spring'].includes(row.reactivity.curve)) problems.push('unknown reactivity curve')
  const [blo, bhi] = row.band
  if (blo < 20 || bhi > 20000 || blo > bhi) problems.push('band outside 20..20000')
  if (outside(row.analysis.pulseGate, 0, 1)) problems.push('pulse gate outside 0..1')
  if (outside(row.analysis.snapGate, 0, 1)) problems.push('snap gate outside 0..1')
  if (outside(row.analysis.snapHoldMs, 50, 1000)) problems.push('snap hold outside 50..1000 ms')
  return problems
}
