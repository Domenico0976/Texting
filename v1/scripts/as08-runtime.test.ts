import assert from 'node:assert/strict'
import test from 'node:test'
import { createPresetRuntime } from '../src/canvas/lib/preset-runtime'
import { makePresetRow } from '../src/canvas/lib/preset-row'
import { modulationFromConfig } from '../src/canvas/lib/modulation'
import { EMPTY_ANALYSIS } from '../src/canvas/lib/analysis'

const REACT = {
  band: [40, 250] as [number, number],
  response: 0.2,
  range: [1, 0.55] as [number, number],
  force: 0.75,
  curve: 'linear' as const,
}

const allCells = Array.from({ length: 25 }, (_, i) => ({ x: i % 5, y: Math.floor(i / 5) }))

const rows = [
  makePresetRow('as08-offset', { scene: 'AS-08', element: 'Whole Shape', param: 'Offset X' }, 'Bass', {
    scope: 'shape',
    depth: 2,
    modulations: [
      {
        ...modulationFromConfig('m-offset', 'low-freq', REACT, 'element.offsetX'),
        motion: 'whole',
        direction: 'right',
        edge: 'loop',
      },
    ],
  }),
  makePresetRow('as08-rotation', { scene: 'AS-08', element: 'Grid', cell: 'Cell 3x3', param: 'Rotation' }, 'Bass', {
    scope: 'cells',
    cells: [{ x: 2, y: 2 }],
    depth: 90,
    modulations: [modulationFromConfig('m-rotation', 'low-freq', REACT, 'cell.rotation')],
  }),
]

test('element offset steps on onsets, returns to base on pause, and cell rotation is independent', () => {
  const runtime = createPresetRuntime()
  let onsets = 0
  const reader = { value: () => 0.78, onsetCount: () => onsets, analysis: () => EMPTY_ANALYSIS }
  const grid = { cols: 5, rows: 5, filledCells: allCells }
  const step = (playing = true) => runtime.step({
    rows, reader, dt: 1 / 60, audioActive: true, playing, autoGain: false, grid,
  })

  const first = step()
  assert.equal(first.element.offsetX, 0)
  assert.ok(Math.abs(first.cells['2:2']?.rotationDelta ?? 0) > 0)

  onsets = 1
  const second = step()
  assert.equal(second.element.offsetX, 1)

  onsets = 2
  const third = step()
  assert.equal(third.element.offsetX, 2)

  const paused = step(false)
  assert.equal(paused.element.offsetX, 0)
  assert.equal(paused.element.offsetY, 0)
  assert.equal(paused.element.wrapX, 0)
})

test('continuous element rotation, scale and opacity share the frame', () => {
  const runtime = createPresetRuntime()
  const continuousRows = ['element.rotation', 'element.scale', 'element.opacity'].map((target, i) =>
    makePresetRow(`as08-cont-${i}`, { scene: 'AS-08', element: 'Whole Shape', param: 'Transform' }, 'Bass', {
      scope: 'shape',
      depth: target === 'element.rotation' ? 90 : 0.5,
      modulations: [modulationFromConfig(`m-cont-${i}`, 'low-freq', REACT, target as 'element.rotation' | 'element.scale' | 'element.opacity')],
    }),
  )
  const reader = { value: () => 0.78, onsetCount: () => 0, analysis: () => EMPTY_ANALYSIS }
  const frame = runtime.step({
    rows: continuousRows, reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
    grid: { cols: 5, rows: 5, filledCells: allCells },
  })
  assert.ok((frame.element.rotation ?? 0) > 0)
  assert.ok((frame.element.scale ?? 0) > 0)
  assert.ok((frame.element.opacity ?? 0) > 0)
})

test('a zero element frame leaves the grid data untouched', () => {
  const runtime = createPresetRuntime()
  const reader = { value: () => 0.2, onsetCount: () => 0, analysis: () => EMPTY_ANALYSIS }
  const grid = { cols: 5, rows: 5, filledCells: allCells }
  const before = JSON.stringify(grid.filledCells)
  const frame = runtime.step({
    rows, reader, dt: 1 / 60, audioActive: true, playing: false, autoGain: false, grid,
  })
  assert.equal(frame.element.offsetX, 0)
  assert.equal(JSON.stringify(grid.filledCells), before)
})
