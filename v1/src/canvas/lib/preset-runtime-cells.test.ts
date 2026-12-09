import test from 'node:test'
import assert from 'node:assert/strict'
import { createPresetRuntime, type PresetRowLike, type RuntimeSampleReader } from './preset-runtime.ts'
import { DEFAULT_ROW_ANALYSIS } from './analysis.ts'
import { makeAnalysisFrame } from './test-frame.ts'
import type { PropertyPath } from './modulation.ts'

const reader = (level = 1): RuntimeSampleReader => ({
  value: () => level,
  onsetCount: () => 0,
  analysis: () => makeAnalysisFrame({ level }),
})

const row = (
  target: PropertyPath,
  opts: { edge?: 'stop' | 'loop' | 'pingpong'; scope?: 'shape' | 'cells'; cells?: { x: number; y: number }[]; over?: Partial<PresetRowLike> } = {},
): PresetRowLike => ({
  id: 'r1',
  scope: opts.scope ?? 'cells',
  cells: opts.cells ?? [{ x: 2, y: 2 }],
  presetId: 'dB',
  sensitivity: 72,
  depth: 2,
  band: [20, 20000],
  enabled: true,
  reactivity: { response: 0.2, curve: 'linear' },
  analysis: DEFAULT_ROW_ANALYSIS,
  modulations: [{
    id: 'm1',
    target,
    source: 'dB',
    enabled: true,
    ...(opts.edge ? { edge: opts.edge } : {}),
    reactivity: { response: 0.2, range: [0, 1], force: 1, curve: 'linear' },
  }],
  ...opts.over,
})

const grid = () => ({
  cols: 5,
  rows: 5,
  filledCells: [{ x: 2, y: 2 }, { x: 3, y: 2 }],
})

const step = (
  runtime: ReturnType<typeof createPresetRuntime>,
  rows: PresetRowLike[],
  g = grid(),
  opts: { playing?: boolean; level?: number; dt?: number } = {},
) => runtime.step({
  rows,
  reader: reader(opts.level ?? 1),
  dt: opts.dt ?? 1 / 60,
  audioActive: true,
  playing: opts.playing ?? true,
  autoGain: false,
  grid: g,
})

test('a Cells offset writes the ink override and never the layout', () => {
  const runtime = createPresetRuntime()
  const g = grid()
  const before = JSON.stringify(g.filledCells)
  const out = step(runtime, [row('cell.offsetX')], g, { dt: 0.5 })
  assert.equal(JSON.stringify(g.filledCells), before, 'the input grid is read-only')
  const only = out.cells['2:2']
  assert.ok(only, 'the picked cell owns an entry')
  assert.equal(only.offsetMaskX, 1, 'the axis is owned')
  assert.equal(only.offsetMaskY ?? 0, 0, 'the other axis is untouched')
  assert.equal(out.cells['3:2'], undefined, 'the neighbour cell does not move')
  assert.equal(out.properties['cell.offsetX'] ?? 0, 0, 'a cell target never lands in shape properties')
})

test('a Cells offset never changes the cell coordinates', () => {
  const runtime = createPresetRuntime()
  const out = step(runtime, [row('cell.offsetX')], grid(), { dt: 0.5 })
  assert.deepEqual(Object.keys(out.cells), ['2:2'], 'the cell keeps its key (its coordinate)')
})

test('cell.size stays in the packed cell channel for both scopes', () => {
  const runtime = createPresetRuntime()
  const shape = step(runtime, [row('cell.size', { scope: 'shape' })], grid(), { dt: 0.2 })
  assert.equal(shape.properties['cell.size'] ?? 0, 0, 'shape scope does not write shape properties')
  assert.ok(shape.cells['2:2'], 'every filled cell receives the delta')
  assert.ok(shape.cells['3:2'], 'every filled cell receives the delta')
  const cells = step(runtime, [row('cell.size')], grid(), { dt: 0.2 })
  assert.ok(cells.cells['2:2'], 'the picked cell receives the delta')
  assert.equal(cells.cells['3:2'], undefined, 'a cells row stays local')
})

test('cell.opacity is an ink alpha, not a hole in the grid', () => {
  const runtime = createPresetRuntime()
  const out = step(runtime, [row('cell.opacity')], grid(), { dt: 0.2 })
  assert.ok(out.cells['2:2'])
  assert.ok(Math.abs(out.cells['2:2'].alphaDelta) > 0)
  assert.equal(out.properties['cell.opacity'] ?? 0, 0)
})

test('pause clears the Cells overrides instead of freezing the ink', () => {
  const runtime = createPresetRuntime()
  step(runtime, [row('cell.offsetX')], grid(), { dt: 0.5 })
  const paused = step(runtime, [row('cell.offsetX')], grid(), { playing: false, dt: 1 / 60 })
  assert.deepEqual(paused.cells, {}, 'no override survives the pause')
})

