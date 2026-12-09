// AS-11 — lifecycle and verification tests. The A1–A4/A7–A10 vectors live in the
// as08/as09/as10 suites; this file closes A5 and A6 and pins the retired #0 path.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createPresetRuntime } from '../src/canvas/lib/preset-runtime'
import { makePresetRow, type PresetRow } from '../src/canvas/lib/preset-row'
import { modulationFromConfig, type PropertyPath } from '../src/canvas/lib/modulation'
import { DEFAULT_ROW_ANALYSIS, type AnalysisFrame } from '../src/canvas/lib/analysis'

const REACT = {
  band: [40, 250] as [number, number],
  response: 0.2,
  range: [1, 0.55] as [number, number],
  force: 0.75,
  curve: 'linear' as const,
}

const allCells = Array.from({ length: 25 }, (_, i) => ({ x: i % 5, y: Math.floor(i / 5) }))
const grid = { cols: 5, rows: 5, filledCells: allCells }
const FRAME: AnalysisFrame = {
  time: 0,
  playing: true,
  level: 0.5,
  bpm: { value: 120, confidence: 0.9, phase: 0, beat: 0, source: 'detected', locked: true },
  pulse: { attack: { default: 0, punchy: 0, soft: 0 }, sustain: 0 },
}

const row = (id: string, target: PropertyPath, depth: number, enabled = true): PresetRow => makePresetRow(
  id,
  { scene: 'AS-11', element: 'Whole Shape', param: 'Test' },
  'Bass',
  {
    scope: 'shape',
    enabled,
    depth,
    analysis: DEFAULT_ROW_ANALYSIS,
    modulations: [modulationFromConfig(`${id}-m`, 'low-freq', REACT, target)],
  },
)

const step = (
  runtime: ReturnType<typeof createPresetRuntime>,
  rows: PresetRow[],
  options: { playing?: boolean; audioActive?: boolean } = {},
) => runtime.step({
  rows,
  reader: { value: () => 1, onsetCount: () => 0, analysis: () => FRAME },
  dt: 1 / 60,
  audioActive: options.audioActive ?? true,
  playing: options.playing ?? true,
  autoGain: false,
  grid,
})

test('A5: pause at the peak returns the continuous delta to base in ~200 ms; the grid is untouched', () => {
  const runtime = createPresetRuntime()
  const rows = [row('a5-rotation', 'element.rotation', 90)]
  let frame = step(runtime, rows)
  for (let i = 0; i < 30; i++) frame = step(runtime, rows)
  const peak = frame.element.rotation ?? 0
  assert.ok(peak > 80, `expected a peak near 90, got ${peak}`)
  const before = JSON.stringify(grid.filledCells)

  for (let i = 0; i < 12; i++) frame = step(runtime, rows, { playing: false })
  assert.ok(Math.abs(frame.element.rotation ?? 0) < 3, `expected base after 200 ms, got ${frame.element.rotation}`)
  assert.equal(JSON.stringify(grid.filledCells), before)

  const resumed = step(runtime, rows)
  assert.ok((resumed.element.rotation ?? 0) > 0)
  assert.ok((resumed.element.rotation ?? 0) < peak)
})

test('A5: a continuous element offset advances while live and rewinds on pause without writing the grid', () => {
  const runtime = createPresetRuntime()
  const rows = [makePresetRow(
    'a5-step',
    { scene: 'AS-11', element: 'Whole Shape', param: 'Offset X' },
    'Bass',
    {
      scope: 'shape',
      depth: 2,
      analysis: DEFAULT_ROW_ANALYSIS,
      modulations: [{
        ...modulationFromConfig('a5-step-m', 'low-freq', REACT, 'element.offsetX'),
        motion: 'whole',
        direction: 'right',
        edge: 'stop',
      }],
    },
  )]
  const before = JSON.stringify(grid.filledCells)
  let moving = step(runtime, rows)
  for (let i = 0; i < 30; i++) moving = step(runtime, rows)
  assert.ok(moving.element.offsetX > 0, 'continuous Pac-Man moves while live')
  assert.equal(moving.element.wrapX, 1)
  assert.equal(moving.element.gridWrapX ?? 0, 0, 'default keeps the grid intact')
  assert.equal(moving.element.gridOffsetX ?? 0, 0, 'default never offsets the grid')
  const paused = runtime.step({
    rows,
    reader: { value: () => 1, onsetCount: () => 0, analysis: () => FRAME },
    dt: 1 / 60, audioActive: true, playing: false, autoGain: false, grid,
  })
  assert.equal(paused.element.offsetX, 0)
  assert.equal(JSON.stringify(grid.filledCells), before)
})

test('A5b: ping pong restarts the pulse on each modulation trigger and bounces at depth', () => {
  const single = { cols: 5, rows: 5, filledCells: [{ x: 2, y: 2 }] }
  const runtime = createPresetRuntime()
  const rows = [makePresetRow(
    'a5-ping',
    { scene: 'AS-11', element: 'Whole Shape', param: 'Offset X' },
    'BPM',
    {
      scope: 'shape',
      depth: 2,
      analysis: DEFAULT_ROW_ANALYSIS,
      modulations: [{
        ...modulationFromConfig('a5-ping-m', 'bpm', REACT, 'element.offsetX'),
        motion: 'whole',
        direction: 'right',
        edge: 'pingpong',
      }],
    },
  )]
  let frame = runtime.step({
    rows,
    reader: { value: () => 1, onsetCount: () => 0, analysis: () => FRAME },
    dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: single,
  })
  assert.equal(frame.element.offsetX, 0, 'no trigger yet')

  const triggered = (beat: number) => runtime.step({
    rows,
    reader: { value: () => 1, onsetCount: () => 0, analysis: () => ({ ...FRAME, bpm: { ...FRAME.bpm, beat } }) },
    dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: single,
  })
  frame = triggered(1)
  assert.ok(frame.element.offsetX > 0)
  assert.equal(frame.element.gridWrapX ?? 0, 0, 'ping pong keeps the grid still')
  assert.equal(frame.element.gridOffsetX ?? 0, 0)
  let peak = frame.element.offsetX
  for (let i = 0; i < 120; i++) {
    frame = triggered(1)
    peak = Math.max(peak, frame.element.offsetX)
  }
  assert.ok(peak > 1.5, 'the pulse reaches the depth')
  const restart = triggered(2)
  assert.ok(restart.element.offsetX < peak, 'the next modulation restarts from base')

  const paused = runtime.step({
    rows,
    reader: { value: () => 1, onsetCount: () => 0, analysis: () => ({ ...FRAME, bpm: { ...FRAME.bpm, beat: 2 } }) },
    dt: 1 / 60, audioActive: true, playing: false, autoGain: false, grid: single,
  })
  assert.equal(paused.element.offsetX, 0)
})

test('A6: disable gates the output and keeps the movement; re-enable resumes; remove and unload return base', () => {
  const runtime = createPresetRuntime()
  const rows = [makePresetRow(
    'a6-step',
    { scene: 'AS-11', element: 'Whole Shape', param: 'Offset X' },
    'Bass',
    {
      scope: 'shape',
      depth: 3,
      analysis: DEFAULT_ROW_ANALYSIS,
      modulations: [{
        ...modulationFromConfig('a6-step-m', 'low-freq', REACT, 'element.offsetX'),
        motion: 'whole',
        direction: 'right',
        edge: 'stop',
      }],
    },
  )]
  let moving = step(runtime, rows)
  for (let i = 0; i < 30; i++) moving = step(runtime, rows)
  assert.ok(moving.element.offsetX > 0)

  const disabledRows = [{ ...rows[0], enabled: false }]
  const disabled = step(runtime, disabledRows)
  assert.equal(disabled.element.offsetX, 0)
  assert.equal(disabled.modulations[0]?.reason, 'disabled')

  const reenabled = step(runtime, rows)
  assert.ok(reenabled.element.offsetX > 0, 'disable preserves the internal movement')

  const removed = step(runtime, [])
  assert.equal(removed.element.offsetX, 0)
  assert.deepEqual(removed.modulations, [])

  const unloaded = step(runtime, rows, { audioActive: false })
  assert.equal(unloaded.element.offsetX, 0)
})

test('A5c: loop + Add Ping Pong layers the bounce on the stepped wrap', () => {
  const single = { cols: 5, rows: 5, filledCells: [{ x: 2, y: 2 }] }
  const runtime = createPresetRuntime()
  const row = (addPingPong: boolean) => makePresetRow(
    addPingPong ? 'a5c-ping' : 'a5c-plain',
    { scene: 'AS-11', element: 'Whole Shape', param: 'Offset X' },
    'BPM',
    {
      scope: 'shape',
      depth: 2,
      analysis: DEFAULT_ROW_ANALYSIS,
      modulations: [{
        ...modulationFromConfig(addPingPong ? 'a5c-ping-m' : 'a5c-plain-m', 'bpm', REACT, 'element.offsetX'),
        motion: 'whole',
        direction: 'right',
        edge: 'loop',
        addPingPong,
      }],
    },
  )
  const triggered = (rows: PresetRow[], beat: number) => runtime.step({
    rows,
    reader: { value: () => 1, onsetCount: () => 0, analysis: () => ({ ...FRAME, bpm: { ...FRAME.bpm, beat } }) },
    dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: single,
  })
  const plain = [row(false)]
  triggered(plain, 0)
  triggered(plain, 1)
  const plainFrame = triggered(plain, 1)

  const ping = [row(true)]
  triggered(ping, 0)
  triggered(ping, 1)
  let pingFrame = triggered(ping, 1)
  for (let i = 0; i < 24; i++) pingFrame = triggered(ping, 1)

  assert.ok(pingFrame.element.offsetX > plainFrame.element.offsetX, 'the bounce adds to the stepped loop')
  assert.equal(pingFrame.element.wrapX, 1)
  assert.equal(pingFrame.element.gridWrapX, 1, 'loop wraps the grid')
  assert.equal(pingFrame.element.gridOffsetX, plainFrame.element.gridOffsetX, 'the pingpong bounce does not move the grid')
})

test('AS-11: no legacy #0 fallback exists in the runtime surface', () => {
  const runtime = createPresetRuntime()
  const frame = step(runtime, [])
  assert.deepEqual(frame.modulations, [])
  assert.ok(Object.values(frame.properties).every((value) => value === 0))
  assert.deepEqual(frame.cells, {})
  assert.equal(frame.element.offsetX, 0)
  assert.equal(frame.element.rotation, 0)
  assert.equal(frame.element.scale, 0)
  assert.equal(frame.element.opacity, 0)
})
