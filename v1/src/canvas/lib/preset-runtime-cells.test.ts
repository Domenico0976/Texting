import test from 'node:test'
import assert from 'node:assert/strict'
import { compilePresetRows, createPresetRuntime, type PresetRowLike, type RuntimeSampleReader } from './preset-runtime.ts'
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
  // T208: the range modulation writes the absolute alpha; the legacy delta channel stays empty
  assert.ok(Math.abs(out.cells['2:2'].absolute?.opacity ?? 0) > 0)
  assert.equal(out.properties['cell.opacity'] ?? 0, 0)
})

test('pause clears the Cells overrides instead of freezing the ink', () => {
  const runtime = createPresetRuntime()
  step(runtime, [row('cell.offsetX')], grid(), { dt: 0.5 })
  const paused = step(runtime, [row('cell.offsetX')], grid(), { playing: false, dt: 1 / 60 })
  assert.deepEqual(paused.cells, {}, 'no override survives the pause')
})

// S3/spec 144: the movement edge decides whether the axis rolls (loop) or exits (stop/pingpong).
// The dB gate opens once per level crossing, so alternating a low and a loud frame is one step.
const stepLevel = (runtime: ReturnType<typeof createPresetRuntime>, rows: PresetRowLike[], level: number) =>
  runtime.step({
    rows,
    reader: { value: () => level, onsetCount: () => 0, analysis: () => makeAnalysisFrame({ level }) },
    dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: grid(),
  })

test('S3: a looped Cells offset carries the wrap flag, stop and pingpong do not', () => {
  for (const edge of ['stop', 'loop', 'pingpong'] as const) {
    const runtime = createPresetRuntime()
    const rows = [row('cell.offsetX', { edge })]
    let out = stepLevel(runtime, rows, 0.4)
    for (const level of [1, 0.4, 1, 0.4, 1]) out = stepLevel(runtime, rows, level)   // three opens
    const cell = out.cells['2:2']
    assert.ok(cell, `${edge}: the cell owns an entry`)
    assert.equal(cell.offsetWrapX ?? 0, edge === 'loop' ? 1 : 0, `${edge}: wrap flag`)
    if (edge === 'loop') assert.ok((cell.offsetX ?? 0) >= 2, `loop keeps travelling (got ${cell.offsetX})`)
  }
})

const second = (base: PresetRowLike, id: string): PresetRowLike => ({
  ...base,
  id: `row-${id}`,
  modulations: base.modulations.map((m) => ({ ...m, id: `mod-${id}` })),
})

test('T191: two rows on the same parameter apply to their own cells', () => {
  const runtime = createPresetRuntime()
  const a = row('cell.rotation', { cells: [{ x: 2, y: 2 }] })
  const b = second(row('cell.rotation', { cells: [{ x: 3, y: 2 }] }), 'b')
  const out = step(runtime, [a, b], grid(), { dt: 0.5 })
  assert.ok(Math.abs(out.cells['2:2']?.absolute?.rotation ?? 0) > 0, 'row a moves its cell')
  assert.ok(Math.abs(out.cells['3:2']?.absolute?.rotation ?? 0) > 0, 'row b moves its own cell')
})

test('T208: a range pins the value instead of shifting the base', () => {
  const runtime = createPresetRuntime()
  const base = row('cell.rotation', { cells: [{ x: 2, y: 2 }] })
  const pinned = {
    ...base,
    modulations: [{
      ...base.modulations[0],
      reactivity: { response: 0.2, range: [30, 60] as [number, number], force: 1, curve: 'linear' as const },
    }],
  }
  const out = step(runtime, [pinned], grid(), { dt: 1 })
  const value = out.cells['2:2']?.absolute?.rotation ?? 0
  assert.ok(value > 50, `the cell follows the window (near 60), not base + travel: ${value}`)
  assert.ok(value <= 60.001, `never past the window: ${value}`)
})

test('T203: the Response trims reach the compiled signal config', () => {  const [mod] = compilePresetRows([row('cell.size', { over: { signal: { threshold: 0.3, attack: 0.01 } } })])
  assert.equal(mod.signal.threshold, 0.3)
  assert.equal(mod.signal.attack, 0.01)
  const [plain] = compilePresetRows([row('cell.size')])
  assert.notEqual(plain.signal.threshold, 0.3, 'without trims the preset config stays')
})

test('T205: the row auto gain overrides the global one', () => {
  const [on] = compilePresetRows([row('cell.size')])
  assert.equal(on.signal.autoGain, undefined, 'no row choice: the input decides')
  const [off] = compilePresetRows([row('cell.size', { over: { signal: { autoGain: false } } })])
  assert.equal(off.signal.autoGain, false)
})

test('T191: one cell with two bindings on the same parameter takes only the first', () => {
  const a = row('cell.rotation', { cells: [{ x: 2, y: 2 }] })
  const b = second(row('cell.rotation', { cells: [{ x: 2, y: 2 }] }), 'b')
  const single = step(createPresetRuntime(), [a], grid(), { dt: 0.5 })
  const out = step(createPresetRuntime(), [a, b], grid(), { dt: 0.5 })
  assert.equal(out.cells['2:2'].absolute?.rotation, single.cells['2:2'].absolute?.rotation, 'not the sum of the two')
  const applied = out.modulations.filter((m) => m.target === 'cell.rotation').map((m) => m.applied)
  assert.deepEqual(applied, [true, false], 'the second row is reported as not applied')
  assert.equal(out.modulations.filter((m) => m.target === 'cell.rotation')[1].reason, 'conflict')
})

