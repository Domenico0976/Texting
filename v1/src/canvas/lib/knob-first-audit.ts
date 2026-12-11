// knob-first-audit.ts — T145: exercise every PropertyPath through the preset runtime with a
// synthetic binding, one at a time. The result is the table the review cites: did the path move,
// did it return to base on pause, and did it leak into another layer.
import { DEFAULT_ROW_ANALYSIS, type AnalysisFrame } from './analysis.ts'
import type { CellCoord } from './audio.ts'
import { canonicalCellProperty } from './cell-field.ts'
import { PROPERTY_PATHS, type PropertyPath } from './modulation.ts'
import { CONTROLLED_PATHS } from './modulation-catalog.ts'
import {
  createPresetRuntime, type CellModulation, type PresetRowLike, type RuntimeFrame, type RuntimeSampleReader,
} from './preset-runtime.ts'

const FRAME: AnalysisFrame = {
  time: 1,
  playing: true,
  level: 1,
  bands: { low: 1, mid: 1, high: 1 },
  onsets: { kick: 0, snare: 0, hihat: 0, low: 0 },
  bpm: { value: null, confidence: 0, phase: 0, beat: 0, source: 'none', locked: false },
  pulse: { attack: { default: 0, punchy: 0, soft: 0 }, sustain: 0 },
}
const READER: RuntimeSampleReader = { value: () => 1, onsetCount: () => 0, analysis: () => FRAME }
const GRID = { cols: 5, rows: 5, filledCells: [{ x: 2, y: 2 }] as CellCoord[] }
const MOVEMENT = new Set(['cell.offset', 'cell.offsetX', 'cell.offsetY'])

const CELL_CHANNEL: Record<string, keyof CellModulation> = {
  'cell.size': 'scaleDelta', 'cell.scale': 'scaleDelta',
  'cell.rotation': 'rotationDelta',
  'cell.opacity': 'alphaDelta',
  'cell.cornerRadius': 'radiusDelta',
  'cell.roundness': 'roundnessDelta',
  'cell.aspect': 'aspectDelta',
  'cell.innerRadius': 'innerRadiusDelta',
  'cell.padding': 'paddingDelta',
  // T159: the per-cell goop surface is the force only (reach/decay/profile are shape globals)
  'cell.goopForce': 'goopForceDelta',
  'cell.orthoAttraction': 'goopForceDelta',
  'cell.diagAttraction': 'goopForceDelta',
}

export type AuditRow = {
  path: PropertyPath
  /** a knob for this exact path exists in the panel */
  knob: boolean
  /** measured delta at the driven frame */
  delta: number
  /** measured delta after the pause / return-to-base window */
  returned: number
  /** max |value| written in the other layers at the driven frame */
  leak: number
  channel: string
}

const depthFor = (path: PropertyPath): number =>
  MOVEMENT.has(path) || path === 'element.offsetX' || path === 'element.offsetY' ? 2 : 1

const rowFor = (path: PropertyPath, index: number): PresetRowLike => {
  const movement = MOVEMENT.has(path)
  return {
    id: `audit-${index}`,
    scope: movement ? 'cells' : 'shape',
    cells: movement ? [{ x: 2, y: 2 }] : [],
    presetId: 'dB',
    sensitivity: 72,
    depth: depthFor(path),
    band: [20, 20000],
    enabled: true,
    reactivity: { response: 0.2, curve: 'linear' },
    analysis: DEFAULT_ROW_ANALYSIS,
    modulations: [{
      id: `m-${index}`,
      target: path,
      source: 'db',
      enabled: true,
      ...(movement ? { edge: 'stop' as const, motion: 'whole' as const } : {}),
      reactivity: { response: 0.2, range: [0, 1], force: 1, curve: 'linear' },
    }],
  }
}

const channelOf = (path: PropertyPath): string =>
  CELL_CHANNEL[path] ?? (path === 'element.offsetX' || path === 'element.offsetY' ? 'element' : path.startsWith('element.') ? 'element' : 'properties')

const valueOf = (out: RuntimeFrame, path: PropertyPath): number => {
  if (path.startsWith('element.')) {
    const key = path.slice(8) as 'offsetX' | 'offsetY' | 'rotation' | 'scale' | 'opacity'
    return out.element[key] ?? 0
  }
  if (path.startsWith('cell.')) {
    const cell = out.cells['2:2']
    if (!cell) return 0
    if (path === 'cell.offset' || path === 'cell.offsetX') return cell.offsetX ?? 0
    if (path === 'cell.offsetY') return cell.offsetY ?? 0
    // T208: a range modulation writes the value itself, not a delta
    const name = canonicalCellProperty(path)
    const fixed = name ? cell.absolute?.[name] : undefined
    if (fixed !== undefined) return fixed
    return (cell[CELL_CHANNEL[path] ?? 'scaleDelta'] as number) ?? 0
  }
  return out.properties[path] ?? 0
}

const leakOf = (out: RuntimeFrame, path: PropertyPath): number => {
  const values: number[] = []
  if (!path.startsWith('element.')) {
    values.push(out.element.offsetX ?? 0, out.element.offsetY ?? 0, out.element.rotation ?? 0, out.element.scale ?? 0, out.element.opacity ?? 0)
  }
  if (!path.startsWith('cell.')) {
    for (const cell of Object.values(out.cells)) {
      for (const key of Object.keys(cell)) {
        if (key !== 'active') values.push(Math.abs(Number((cell as Record<string, unknown>)[key]) || 0))
      }
    }
  } else {
    for (const [key, value] of Object.entries(out.properties)) if (key !== path) values.push(Math.abs(value))
  }
  if (path.startsWith('element.') || path.startsWith('cell.')) {
    for (const [key, value] of Object.entries(out.properties)) {
      // shape/shape rows write only their own path; grid.lineWidth is its own property
      values.push(Math.abs(key === path ? 0 : value))
    }
  }
  return values.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
}

/** One synthetic binding per path, stepped, then paused. Returns the 35/35 audit table. */
export const auditKnobFirst = (): AuditRow[] => PROPERTY_PATHS.map((path, index) => {
  const runtime = createPresetRuntime()
  const row = rowFor(path, index)
  const input = (playing: boolean) => ({
    rows: [row], reader: READER, dt: 0.1, audioActive: true, playing, autoGain: false, grid: GRID,
  })
  let out = runtime.step(input(true))
  for (let tick = 0; tick < 7; tick++) out = runtime.step(input(true))
  const delta = valueOf(out, path)
  const leak = leakOf(out, path)
  for (let tick = 0; tick < 25; tick++) out = runtime.step(input(false))
  return {
    path,
    knob: (CONTROLLED_PATHS as string[]).includes(path),
    delta,
    returned: valueOf(out, path),
    leak,
    channel: channelOf(path),
  }
})
