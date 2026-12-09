// preset-export.ts — T69: the flat, serializable form of the dock's React-to settings.
// One exported row = one dock binding. Depth is signed in the target's unit; band is Hz.
import { pathLabel, type PresetRow, type RowReactivity } from './preset-row.ts'
import type { RowAnalysis } from './analysis.ts'

export type ExportedRow = {
  path: PresetRow['path']
  scope: PresetRow['scope']
  cells: PresetRow['cells']
  label: string
  source: string
  sensitivity: number
  depth: number
  band: [number, number]
  enabled: boolean
  reactivity: RowReactivity
  analysis: RowAnalysis
  effectScope?: PresetRow['effectScope']
  modulations: { target: string; enabled: boolean }[]
}

export type PresetExport = {
  version: 1
  scene: string
  rows: ExportedRow[]
}

export const exportPresetRows = (rows: readonly PresetRow[], scene = 'Grid'): PresetExport => ({
  version: 1,
  scene,
  rows: rows.map((r) => ({
    path: { ...r.path },
    scope: r.scope,
    cells: r.cells.map((c) => ({ ...c })),
    label: pathLabel(r.path),
    source: r.presetId,
    sensitivity: r.sensitivity,
    depth: r.depth,
    band: [...r.band] as [number, number],
    enabled: r.enabled,
    reactivity: { ...r.reactivity },
    analysis: { ...r.analysis },
    effectScope: r.effectScope,
    modulations: r.modulations.map((m) => ({
      target: typeof m.target === 'string' ? m.target : `${m.target.effect}.${m.target.param}`,
      enabled: m.enabled !== false,
    })),
  })),
})

export const downloadPresetExport = (payload: PresetExport): void => {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'react-to-settings.json'
  a.click()
  URL.revokeObjectURL(url)
}
