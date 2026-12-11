import test from 'node:test'
import assert from 'node:assert/strict'
import { createPresetRuntime, type PresetRowLike, type RuntimeSampleReader } from './preset-runtime.ts'
import { DEFAULT_ROW_ANALYSIS } from './analysis.ts'
import { makeAnalysisFrame } from './test-frame.ts'
import { packCellFrames, resolveCellFrames, defaultCellGlobals } from './cell-field.ts'
import type { PropertyPath } from './modulation.ts'

const reader = (level = 1): RuntimeSampleReader => ({
  value: () => level,
  onsetCount: () => 0,
  analysis: () => makeAnalysisFrame({ level }),
})

const row = (target: PropertyPath, cells: { x: number; y: number }[]): PresetRowLike => ({
  id: 'r1',
  scope: 'cells',
  cells,
  presetId: 'dB',
  sensitivity: 72,
  depth: 1.4,
  band: [20, 20000],
  enabled: true,
  reactivity: { response: 0.2, curve: 'linear' },
  analysis: DEFAULT_ROW_ANALYSIS,
  modulations: [{
    id: 'm1', target, source: 'dB', enabled: true,
    reactivity: { response: 0.2, range: [0, 1], force: 1, curve: 'linear' },
  }],
})

const step = (rows: PresetRowLike[], filledCells: { x: number; y: number }[]) =>
  createPresetRuntime().step({
    rows,
    reader: reader(1),
    dt: 0.3,
    audioActive: true,
    playing: true,
    autoGain: false,
    grid: { cols: 5, rows: 5, filledCells },
  })

test('cell.padding shrinks the primitive and never inverts it', () => {
  const rows = step([row('cell.padding', [{ x: 2, y: 2 }])], [{ x: 2, y: 2 }])
  // T208: the range modulation writes the absolute padding
  const delta = rows.cells['2:2']?.absolute?.padding ?? 0
  assert.ok(delta > 0, 'the padding value reaches the cell')
  const effective = resolveCellFrames({
    globals: defaultCellGlobals(),
    overrides: new Map(),
    audio: new Map([[1, { padding: 3 }]]),
    cells: [{ id: 1, x: 2, y: 2, fill: 1 }],
  })
  assert.equal(effective[0].padding, 0.3, 'padding clamps to its declared max, it cannot grow the cell')
  const frames = packCellFrames(effective, 64)
  const o = (2 * 64 + 2) * 4
  assert.ok(frames.primitive[o] >= 0, 'the primitive never goes negative')
})

test('padding at its max on a small cell leaves no ink, not a negative box', () => {
  const effective = resolveCellFrames({
    globals: { ...defaultCellGlobals(), size: 0.2 },
    overrides: new Map(),
    audio: new Map([[1, { padding: 0.3 }]]),
    cells: [{ id: 1, x: 1, y: 1, fill: 1 }],
  })
  const frames = packCellFrames(effective, 64)
  const o = (1 * 64 + 1) * 4
  assert.equal(frames.primitive[o], 0, 'size 0.2 - 2*0.3 clamps to 0')
})

test('cell geometry deltas land in their packed channel, not in position', () => {
  const rows = step([
    row('cell.cornerRadius', [{ x: 2, y: 2 }]),
    row('cell.innerRadius', [{ x: 2, y: 2 }]),
    row('cell.goopForce', [{ x: 2, y: 2 }]),
  ], [{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 2, y: 3 }])
  const cell = rows.cells['2:2']
  assert.ok(cell, 'the picked cell receives the modulations')
  assert.ok(Math.abs(cell.absolute?.roundness ?? 0) > 0)
  assert.ok(Math.abs(cell.absolute?.innerRadius ?? 0) > 0)
  assert.ok(Math.abs(cell.absolute?.goopForce ?? 0) > 0)
  assert.equal(cell.offsetX ?? 0, 0, 'geometry never moves the cell')
  assert.equal(cell.offsetMaskX ?? 0, 0)
})

test('an inner radius needs two filled cells at a corner: no geometry means no delta', () => {
  const isolated = step([row('cell.innerRadius', [{ x: 0, y: 0 }])], [{ x: 0, y: 0 }])
  assert.equal(isolated.cells['0:0'], undefined, 'a lone cell has no concave fillet')
  assert.equal(isolated.modulations[0].applied, false)
  assert.equal(isolated.modulations[0].reason, 'no-geometry')

  const paired = step(
    [row('cell.innerRadius', [{ x: 1, y: 1 }])],
    [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }],
  )
  assert.equal(paired.modulations[0].applied, true, 'two neighbours and an empty diagonal give the fillet a corner')
})

test('corner radius needs a free corner, not just a filled cell', () => {
  const filled = [{ x: 1, y: 1 }, { x: 0, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 0 }, { x: 1, y: 2 }]
  const out = step([row('cell.cornerRadius', [{ x: 1, y: 1 }])], filled)
  assert.equal(out.modulations[0].applied, false, 'a cell surrounded on all sides has no free corner')
  assert.equal(out.modulations[0].reason, 'no-geometry')
})


