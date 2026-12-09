import assert from 'node:assert/strict'
import test from 'node:test'
import { createPresetRuntime } from '../src/canvas/lib/preset-runtime'
import { makePresetRow, type PresetRow } from '../src/canvas/lib/preset-row'
import { modulationFromConfig, type PropertyPath } from '../src/canvas/lib/modulation'
import { DEFAULT_ROW_ANALYSIS, type AnalysisFrame, type RowAnalysis } from '../src/canvas/lib/analysis'
import { canonicalCellAudio } from '../src/canvas/lib/cell-audio'

const REACT = {
  band: [40, 250] as [number, number],
  response: 0,
  range: [1, 0.55] as [number, number],
  force: 0.75,
  curve: 'linear' as const,
}

const allCells = Array.from({ length: 25 }, (_, i) => ({ x: i % 5, y: Math.floor(i / 5) }))
const grid = { cols: 5, rows: 5, filledCells: allCells }

const makeFrame = (options: { level?: number; beat?: number; locked?: boolean; attack?: number; bpm?: number | null } = {}): AnalysisFrame => {
  const value = options.bpm === undefined ? 120 : options.bpm
  return {
    time: 0,
    playing: true,
    level: options.level ?? 0.5,
    bpm: {
      value,
      confidence: value == null ? 0 : 0.9,
      phase: 0,
      beat: options.beat ?? 0,
      source: value == null ? 'none' : 'detected',
      locked: options.locked ?? value != null,
    },
    pulse: {
      attack: { default: options.attack ?? 0, punchy: options.attack ?? 0, soft: options.attack ?? 0 },
      sustain: 0,
    },
  }
}

const movementRow = (
  id: string,
  presetId: string,
  target: PropertyPath,
  depth: number,
  analysis: Partial<RowAnalysis> = {},
): PresetRow => makePresetRow(
  id,
  { scene: 'AS-10', element: 'Whole Shape', param: 'Offset X' },
  presetId,
  {
    scope: 'shape',
    depth,
    analysis: { ...DEFAULT_ROW_ANALYSIS, ...analysis },
    modulations: [{
      ...modulationFromConfig(`${id}-m`, 'x', REACT, target),
      motion: 'whole',
      direction: 'right',
      edge: 'loop',
    }],
  },
)

const continuousRow = (id: string, target: PropertyPath, depth: number): PresetRow => makePresetRow(
  id,
  { scene: 'AS-10', element: 'Grid', cell: 'Cell 3x3', param: 'Rotation' },
  'Bass',
  {
    scope: 'cells',
    cells: [{ x: 2, y: 2 }],
    depth,
    modulations: [modulationFromConfig(`${id}-m`, 'low-freq', REACT, target)],
  },
)

const run = (
  runtime: ReturnType<typeof createPresetRuntime>,
  rows: PresetRow[],
  frame: () => AnalysisFrame,
  playing = true,
) => runtime.step({
  rows,
  reader: { value: () => 0.78, onsetCount: () => 0, analysis: frame },
  dt: 1 / 60,
  audioActive: true,
  playing,
  autoGain: false,
  grid,
})

test('A7: BPM division 1/4 steps on quarter boundaries and 1/8 twice as often', () => {
  let beat = 0
  const runtime = createPresetRuntime()
  const quarter = [movementRow('bpm-quarter', 'BPM', 'element.offsetX', 4, { bpmDivision: '1/4' })]
  run(runtime, quarter, () => makeFrame({ beat }))
  beat = 1
  assert.equal(run(runtime, quarter, () => makeFrame({ beat })).element.offsetX, 1)
  beat = 1.5
  assert.equal(run(runtime, quarter, () => makeFrame({ beat })).element.offsetX, 1)
  beat = 2
  assert.equal(run(runtime, quarter, () => makeFrame({ beat })).element.offsetX, 2)

  const eighthRuntime = createPresetRuntime()
  const eighth = [movementRow('bpm-eighth', 'BPM', 'element.offsetX', 4, { bpmDivision: '1/8' })]
  run(eighthRuntime, eighth, () => makeFrame({ beat: 0 }))
  assert.equal(run(eighthRuntime, eighth, () => makeFrame({ beat: 0.5 })).element.offsetX, 1)
  assert.equal(run(eighthRuntime, eighth, () => makeFrame({ beat: 1 })).element.offsetX, 2)
})

test('A7: BPM does not produce a synthetic step without a lock', () => {
  const runtime = createPresetRuntime()
  const rows = [movementRow('bpm-lock', 'BPM', 'element.offsetX', 4)]
  run(runtime, rows, () => makeFrame({ beat: 0, locked: false, bpm: null }))
  const frame = run(runtime, rows, () => makeFrame({ beat: 1, locked: false, bpm: null }))
  assert.equal(frame.element.offsetX, 0)
  assert.equal(frame.modulations[0]?.steps, 0)
})

test('A8: the Pulse preset selects the analysis envelope before the gate', () => {
  const frame = makeFrame({ attack: 0.8 })
  const punchyFrame: AnalysisFrame = { ...frame, pulse: { ...frame.pulse, attack: { default: 0.2, punchy: 0.2, soft: 0.2 } } }
  const punchy = [movementRow('pulse-preset-punchy', 'Pulse', 'element.offsetX', 3, { pulsePreset: 'punchy', pulseGate: 0.5 })]
  const punchyRuntime = createPresetRuntime()
  run(punchyRuntime, punchy, () => punchyFrame)
  assert.equal(run(punchyRuntime, punchy, () => punchyFrame).element.offsetX, 0)

  const soft = [movementRow('pulse-preset-soft', 'Pulse', 'element.offsetX', 3, { pulsePreset: 'soft', pulseGate: 0.5 })]
  const softFrame: AnalysisFrame = { ...frame, pulse: { ...frame.pulse, attack: { default: 0.2, punchy: 0.2, soft: 0.9 } } }
  const softRuntime = createPresetRuntime()
  run(softRuntime, soft, () => softFrame)
  assert.equal(run(softRuntime, soft, () => softFrame).element.offsetX, 1)
})

test('A8: Pulse preset gate opens on the attack and steps once per crossing', () => {
  let attack = 0.1
  const runtime = createPresetRuntime()
  const rows = [movementRow('pulse-gate', 'Pulse', 'element.offsetX', 3, { pulsePreset: 'punchy', pulseGate: 0.5 })]
  run(runtime, rows, () => makeFrame({ attack }))
  attack = 0.8
  assert.equal(run(runtime, rows, () => makeFrame({ attack })).element.offsetX, 1)
  attack = 0.9
  assert.equal(run(runtime, rows, () => makeFrame({ attack })).element.offsetX, 1)
  attack = 0.1
  run(runtime, rows, () => makeFrame({ attack }))
  attack = 0.8
  assert.equal(run(runtime, rows, () => makeFrame({ attack })).element.offsetX, 2)
})

test('A8: Snap BPM samples the level and holds it across the division', () => {
  let beat = 0
  const runtime = createPresetRuntime()
  const rows = [movementRow('snap-bpm', 'Snap & Hold', 'element.offsetX', 2, {
    snapMode: 'bpm', snapDivision: '1/4', snapHoldMs: 250,
  })]
  run(runtime, rows, () => makeFrame({ beat }))
  beat = 1
  assert.equal(run(runtime, rows, () => makeFrame({ beat })).element.offsetX, 1)
  beat = 1.4
  assert.equal(run(runtime, rows, () => makeFrame({ beat })).element.offsetX, 1)
  beat = 2
  assert.equal(run(runtime, rows, () => makeFrame({ beat })).element.offsetX, 2)
})

test('A8: Snap dB uses the gate with hysteresis and never a random value', () => {
  let level = 0.1
  const runtime = createPresetRuntime()
  const rows = [movementRow('snap-db', 'Snap & Hold', 'element.offsetX', 2, {
    snapMode: 'db', snapGate: 0.2, snapHoldMs: 250,
  })]
  run(runtime, rows, () => makeFrame({ level }))
  level = 0.4
  assert.equal(run(runtime, rows, () => makeFrame({ level })).element.offsetX, 1)
  level = 0.19
  assert.equal(run(runtime, rows, () => makeFrame({ level })).element.offsetX, 1)
  level = 0.1
  run(runtime, rows, () => makeFrame({ level }))
  level = 0.4
  assert.equal(run(runtime, rows, () => makeFrame({ level })).element.offsetX, 2)
})

test('signed depth raises or lowers the value; zero is a no-op', () => {
  const positive = run(createPresetRuntime(), [continuousRow('depth-up', 'cell.rotation', 90)], () => makeFrame({}))
  const negative = run(createPresetRuntime(), [continuousRow('depth-down', 'cell.rotation', -90)], () => makeFrame({}))
  const zero = run(createPresetRuntime(), [continuousRow('depth-zero', 'cell.rotation', 0)], () => makeFrame({}))
  assert.ok((positive.cells['2:2']?.rotationDelta ?? 0) > 0)
  assert.ok((negative.cells['2:2']?.rotationDelta ?? 0) < 0)
  assert.equal(zero.cells['2:2']?.rotationDelta ?? 0, 0)
})

test('positive depth grows cell size and opacity through the legacy shrink adapter', () => {
  const size = run(createPresetRuntime(), [continuousRow('size-up', 'cell.size', 0.4)], () => makeFrame({}))
  const opacity = run(createPresetRuntime(), [continuousRow('opacity-up', 'cell.opacity', 0.4)], () => makeFrame({}))
  const sizeCell = size.cells['2:2']
  const opacityCell = opacity.cells['2:2']
  assert.ok(sizeCell && opacityCell)
  assert.ok(canonicalCellAudio(sizeCell).size > 0)
  assert.ok(canonicalCellAudio(opacityCell).opacity > 0)
})

test('pause returns the element frame to base even after a stepped peak', () => {
  let beat = 0
  const runtime = createPresetRuntime()
  const rows = [movementRow('pause-bpm', 'BPM', 'element.offsetX', 4)]
  run(runtime, rows, () => makeFrame({ beat }))
  beat = 1
  assert.equal(run(runtime, rows, () => makeFrame({ beat })).element.offsetX, 1)
  const paused = run(runtime, rows, () => makeFrame({ beat }), false)
  assert.equal(paused.element.offsetX, 0)
  assert.equal(paused.element.wrapX, 0)
})
