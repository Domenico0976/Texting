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
  cells?: { x: number; y: number }[]
}

/** Global rows: every applied target with a non-zero delta maps to its control.
`grid.lineWidth` keeps its legacy control name; `shape.size` has no control. */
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
    if (t === 'cell.scale' || t === 'cell.size' || t === 'shape.size') out.scale += m.delta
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
