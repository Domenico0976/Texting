import test from 'node:test'
import assert from 'node:assert/strict'
import { createPresetRuntime, type PresetRowLike, type RuntimeSampleReader } from './preset-runtime.ts'
import { DEFAULT_ROW_ANALYSIS, type AnalysisFrame } from './analysis.ts'
import { makeAnalysisFrame } from './test-frame.ts'

const reader = (level = 1): RuntimeSampleReader => ({
  value: () => level,
  onsetCount: () => 0,
  analysis: () => makeAnalysisFrame({ level }),
})

const readerFrom = (f: AnalysisFrame): RuntimeSampleReader => ({
  value: () => 0.2,
  onsetCount: () => 0,
  analysis: () => f,
})

const row = (edge: 'stop' | 'loop' | 'pingpong', over: Partial<PresetRowLike> = {}): PresetRowLike => ({
  id: 'r1',
  scope: 'shape',
  cells: [],
  presetId: 'dB',
  sensitivity: 72,
  depth: 2,
  band: [20, 20000],
  enabled: true,
  reactivity: { response: 0.2, curve: 'linear' },
  analysis: DEFAULT_ROW_ANALYSIS,
  modulations: [{
    id: 'm1',
    target: 'element.offsetX',
    source: 'dB',
    enabled: true,
    edge,
    reactivity: { response: 0.2, range: [0, 1], force: 1, curve: 'linear' },
  }],
  ...over,
})

const grid = {
  cols: 5,
  rows: 5,
  filledCells: [{ x: 2, y: 2 }],
}

const step = (
  runtime: ReturnType<typeof createPresetRuntime>,
  rows: PresetRowLike[],
  opts: { playing?: boolean; level?: number; dt?: number } = {},
) => runtime.step({
  rows,
  reader: reader(opts.level ?? 1),
  dt: opts.dt ?? 1 / 60,
  audioActive: true,
  playing: opts.playing ?? true,
  autoGain: false,
  grid,
})

test('stop drifts the ink only and clamps at the full exit, no wrap, no grid offset', () => {
  const runtime = createPresetRuntime()
  const out = step(runtime, [row('stop')], { dt: 0.5 })
  assert.ok(Math.abs(out.element.offsetX ?? 0) > 0.1, 'the ink must move')
  assert.equal(out.element.wrapX ?? 0, 0, 'stop never wraps: the pan halts at the exit')
  assert.equal(out.element.gridOffsetX ?? 0, 0, 'the grid stays at rest')
  assert.equal(out.element.gridWrapX ?? 0, 0, 'the grid does not wrap here')
  // the single cell at (2,2) exits right after 3 cells: the offset clamps there
  const driven = step(runtime, [row('stop')], { dt: 60 })
  assert.equal(driven.element.offsetX, 3, 'fully out right at count - x0')
  const back = step(runtime, [{
    ...row('stop'),
    modulations: [{ ...row('stop').modulations[0], direction: 'left' as const }],
  }], { dt: 60 })
  assert.equal(back.element.offsetX, -3, 'fully out left at -(x1 + 1)')
})

test('loop wraps the ink and never moves the grid', () => {
  const runtime = createPresetRuntime()
  const out = step(runtime, [row('loop')], { dt: 0.5, level: 1 })
  assert.equal(out.element.wrapX, 1, 'the ink keeps going and wraps on the axis')
  assert.equal(out.element.gridWrapX ?? 0, 0, 'the grid is never moved by the element')
  assert.equal(out.element.gridOffsetX ?? 0, 0, 'the grid stays at rest')
})

test('pingpong moves the ink and leaves the grid untouched', () => {
  const runtime = createPresetRuntime()
  const out = step(runtime, [row('pingpong')], { dt: 0.5, level: 1 })
  assert.ok(Math.abs(out.element.offsetX ?? 0) > 0, 'the first level trigger starts the bounce')
  assert.equal(out.element.wrapX ?? 0, 0, 'pingpong never wraps the ink')
  assert.equal(out.element.gridOffsetX ?? 0, 0, 'the grid stays at rest')
  assert.equal(out.element.gridWrapX ?? 0, 0, 'the grid does not wrap here')
})

test('pause returns the ink to base and never touches the grid', () => {
  const runtime = createPresetRuntime()
  step(runtime, [row('stop')], { dt: 0.5 })
  let out = step(runtime, [row('stop')], { playing: false, dt: 0.25 })
  for (let i = 0; i < 20; i++) out = step(runtime, [row('stop')], { playing: false, dt: 1 / 60 })
  assert.ok(Math.abs(out.element.offsetX ?? 0) < 0.01, 'the ink is back at base')
  assert.equal(out.element.gridOffsetX ?? 0, 0, 'the grid stays at rest')
})

test('rotation, scale and opacity deltas stay on the ink layer', () => {
  const runtime = createPresetRuntime()
  const targets = ['element.rotation', 'element.scale', 'element.opacity'] as const
  const out = step(runtime, [{
    ...row('stop'),
    modulations: targets.map((target, i) => ({
      id: `m${i}`, target, source: 'dB', enabled: true,
      reactivity: { response: 0.2, range: [0, 1], force: 1, curve: 'linear' },
    })),
  }], { dt: 0.2 })
  assert.ok(Math.abs(out.element.rotation ?? 0) > 0)
  assert.ok(Math.abs(out.element.scale ?? 0) > 0)
  assert.ok(Math.abs(out.element.opacity ?? 0) > 0)
  assert.equal(out.element.gridOffsetX ?? 0, 0, 'the grid stays at rest')
  assert.equal(out.element.gridWrapX ?? 0, 0, 'the grid does not wrap here')
})

test('T144: two dB bindings read their own band from the same frame', () => {
  const runtime = createPresetRuntime()
  const f: AnalysisFrame = { ...makeAnalysisFrame({ level: 0.2 }), bands: { low: 1, mid: 0, high: 0 } }
  const rowAt = (id: string, target: 'element.scale' | 'element.rotation', band: [number, number]): PresetRowLike => ({
    ...row('stop'),
    id,
    band,
    modulations: [{
      id: `m-${id}`, target, source: 'db', enabled: true,
      reactivity: { response: 0.2, range: [0, 1], force: 1, curve: 'linear' },
    }],
  })
  const out = runtime.step({
    rows: [rowAt('low', 'element.scale', [40, 120]), rowAt('high', 'element.rotation', [6000, 20000])],
    reader: readerFrom(f), dt: 0.25, audioActive: true, playing: true, autoGain: false, grid,
  })
  assert.ok(Math.abs(out.element.scale ?? 0) > 0.01, 'the low band drives scale')
  assert.ok(Math.abs(out.element.rotation ?? 0) < 1e-6, 'the high band is silent in this frame')
})

test('T144: movement onsets come from the frame counters', () => {
  const runtime = createPresetRuntime()
  const moveRow: PresetRowLike = {
    ...row('stop'),
    id: 'onset-row',
    presetId: 'Bass',
    modulations: [{
      id: 'm-onset', target: 'element.offsetX', source: 'kick', enabled: true, edge: 'stop',
      reactivity: { response: 0.2, range: [0, 1], force: 1, curve: 'linear' },
    }],
  }
  const input = (f: AnalysisFrame) => ({
    rows: [moveRow], reader: readerFrom(f), dt: 0.2, audioActive: true, playing: true, autoGain: false, grid,
  })
  runtime.step(input({ ...makeAnalysisFrame({ level: 0.5 }), onsets: { kick: 7, snare: 0, hihat: 0, low: 0 } }))
  const out = runtime.step(input({ ...makeAnalysisFrame({ level: 0.5 }), onsets: { kick: 8, snare: 0, hihat: 0, low: 0 } }))
  assert.ok(Math.abs(out.element.offsetX ?? 0) > 0.01, 'one kick onset steps the movement')
})


