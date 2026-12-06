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
