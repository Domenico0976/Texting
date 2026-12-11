// modulated-feed.ts — pure mapping from engine debug modulations to inspector display.
// The engine never writes stored values; these helpers only decide what the rows show.
import { SHAPE_CONTROL_OF_TARGET } from './cell-inspector.ts'

export type ModEntry = {
  delta: number
  source: string
}

export type DebugModulation = {
  target: string
  source: string
  scope?: 'shape' | 'cells'
  applied: boolean
  delta: number
  /** T208: the pinned value when the row has a range; it is the parameter's real value */
  absolute?: number
  cells?: { x: number; y: number }[]
}

/** Global rows: every applied target with a non-zero delta maps to its control.
`grid.lineWidth` keeps its legacy control name. */
export const buildModulatedMap = (
  modulations: readonly DebugModulation[] | undefined | null,
): Record<string, ModEntry> => {
  const out: Record<string, ModEntry> = {}
  for (const m of modulations ?? []) {
    if (!m.applied || !m.delta || typeof m.target !== 'string') continue
    const prop = m.target === 'grid.lineWidth' ? 'gridWidth' : SHAPE_CONTROL_OF_TARGET[m.target]
    if (prop) out[prop] = { delta: (out[prop]?.delta ?? 0) + m.delta, source: m.source }
  }
  return out
}

/** Per-cell live deltas keyed `${x}:${y}|cell.<prop>`, summed like the engine does. */
export const buildCellLive = (
  modulations: readonly DebugModulation[] | undefined | null,
): Map<string, ModEntry> => {
  const map = new Map<string, ModEntry>()
  for (const m of modulations ?? []) {
    if (!m.applied || !m.delta || m.scope !== 'cells' || typeof m.target !== 'string' || !m.target.startsWith('cell.')) continue
    for (const c of m.cells ?? []) {
      const key = `${c.x}:${c.y}|${m.target}`
      const prev = map.get(key)
      map.set(key, { delta: (prev?.delta ?? 0) + m.delta, source: m.source })
    }
  }
  return map
}

/** Inspector live deltas in row units, summed like the engine composes them.
 * Opacity stays 0..1 here (the panel scales it to 0..100); the engine never
 * writes the stored base, rows only display live = base + delta.
 * Padding/corner rows read shape-scope mods converted to prop units. */
export type InspectorLive = {
  scale: number
  rotation: number
  opacity: number
  offsetX: number
  offsetY: number
  padding: number
  cornerRadius: number
  innerRadius: number
}

export const EMPTY_INSPECTOR_LIVE: InspectorLive = {
  scale: 0, rotation: 0, opacity: 0, offsetX: 0, offsetY: 0,
  padding: 0, cornerRadius: 0, innerRadius: 0,
}

export const buildInspectorLive = (
  modulations: readonly DebugModulation[] | undefined | null,
): InspectorLive => {
  const out: InspectorLive = { ...EMPTY_INSPECTOR_LIVE }
  for (const m of modulations ?? []) {
    if (!m.applied || !Number.isFinite(m.delta) || typeof m.target !== 'string') continue
    const t = m.target
    if (t === 'cell.scale' || t === 'cell.size') out.scale += m.delta
    else if (t === 'cell.rotation') out.rotation += m.delta
    else if (t === 'cell.opacity') out.opacity += m.delta
    else if (t === 'cell.offsetX' || t === 'cell.offset') out.offsetX += m.delta
    else if (t === 'cell.offsetY') out.offsetY += m.delta
    else if (m.scope && m.scope !== 'shape') continue
    else if (t === 'shape.padding') out.padding += m.delta * 100
    else if (t === 'shape.cornerRadius') out.cornerRadius += m.delta * 2
    else if (t === 'shape.innerRadius') out.innerRadius += m.delta * 2
  }
  return out
}

/** One row of the knob feed: the parameter's own unit, never a display unit. */
export type KnobReading = {
  base: number
  value: number
  /** a binding exists on this exact path (persistent marker) */
  assigned: boolean
  /** the field is non-zero right now (live marker) */
  active: boolean
}

export type KnobFeedRow = {
  target: string
  scope: 'shape' | 'cells'
  cells: { x: number; y: number }[]
  enabled: boolean
}

const cellKeyOf = (c: { x: number; y: number }) => `${c.x}:${c.y}`
const intersects = (a: readonly { x: number; y: number }[], b: readonly { x: number; y: number }[]) => {
  if (!b.length) return false
  const set = new Set(b.map(cellKeyOf))
  return a.some((c) => set.has(cellKeyOf(c)))
}

/**
 * The inspector's single source for a parameter's live state. `assigned` comes from the rows (so the
 * marker survives silence), `value` from base + the engine delta, clamped to the target span.
 *
 * Only shape-scope rows move a global knob: a Cells row owns its cells and is shown by the Cells
 * rows, so it never drives the whole-shape value. Its marker still lights up when its cells are part
 * of the current selection.
 */
export const buildKnobFeed = (input: {
  rows?: readonly KnobFeedRow[]
  readings?: readonly DebugModulation[] | null
  bases?: Partial<Record<string, number>>
  spans?: Partial<Record<string, [number, number]>>
  selection?: readonly { x: number; y: number }[]
  epsilon?: number
}): Record<string, KnobReading> => {
  const eps = input.epsilon ?? 1e-4
  const selection = input.selection ?? []
  const deltas = new Map<string, number>()
  const absolutes = new Map<string, number>()
  for (const m of input.readings ?? []) {
    if (!m.applied || typeof m.target !== 'string') continue
    if (m.absolute !== undefined && Number.isFinite(m.absolute)) absolutes.set(m.target, m.absolute)
    if (!Number.isFinite(m.delta)) continue
    if (m.scope === 'cells') continue
    deltas.set(m.target, (deltas.get(m.target) ?? 0) + m.delta)
  }
  const assigned = new Set<string>()
  for (const row of input.rows ?? []) {
    if (!row.enabled) continue
    const live = row.scope === 'shape' || intersects(row.cells, selection)
    if (live) assigned.add(row.target)
  }
  const out: Record<string, KnobReading> = {}
  const paths = new Set<string>([...Object.keys(input.bases ?? {}), ...assigned, ...deltas.keys()])
  for (const path of paths) {
    const base = input.bases?.[path]
    if (typeof base !== 'number' || !Number.isFinite(base)) continue
    const delta = deltas.get(path) ?? 0
    const span = input.spans?.[path]
    // T208: the runtime pins the value when the row has a range; the feed shows that, not base + delta
    const raw = absolutes.get(path) ?? base + delta
    const value = span ? Math.min(Math.max(raw, span[0]), span[1]) : raw
    out[path] = { base, value, assigned: assigned.has(path), active: Math.abs(delta) > eps }
  }
  return out
}
