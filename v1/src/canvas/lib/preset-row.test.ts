import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_BAND, DEFAULT_REACTIVITY, clampBand, clampDepthFor, clampRowSignal, depthSpanFor, makePresetRow, pathLabel,
  rangeFor, rowEffectParam, rowTarget, rowTargetKey, rowTargetLabel, targetForPath, targetTaken, toggleRowCell,
  validatePresetRow, type PresetPath,
} from './preset-row.ts'
import { DEFAULT_ROW_ANALYSIS } from './analysis.ts'

const path: PresetPath = { scene: 'Grid', element: 'Chladni', param: 'Size' }

test('a new row joins path and source with playable defaults', () => {
  const row = makePresetRow('r1', path, 'dB')
  assert.equal(row.id, 'r1')
  assert.equal(row.presetId, 'dB')
  assert.equal(row.scope, 'shape')
  assert.deepEqual(row.cells, [])
  assert.deepEqual(row.band, DEFAULT_BAND)
  assert.equal(row.sensitivity, 72)
  assert.equal(row.depth, 0)
  assert.equal(row.enabled, true)
  assert.deepEqual(row.modulations, [])
  assert.deepEqual(row.reactivity, DEFAULT_REACTIVITY)
  assert.deepEqual(row.analysis, DEFAULT_ROW_ANALYSIS)
  assert.deepEqual(row.signal, {}, 'T203: no response trim until edited')
  assert.equal(pathLabel(path), 'Grid / Chladni')
  assert.equal(targetForPath(path), 'cell.size')
  assert.equal(targetForPath({ scene: 'Grid', element: 'Glyph', param: 'Line width' }), 'grid.lineWidth')
  assert.equal(targetForPath({ scene: 'Grid', element: 'Glyph', param: 'Unknown' }), 'cell.size')
})

test('T211: a target change gets a window for its own type', () => {
  assert.deepEqual(rangeFor('element.rotation'), [0, 360])
  assert.deepEqual(rangeFor('element.scale'), [1, 3])
  assert.deepEqual(rangeFor('element.opacity'), [1, 0])
  assert.deepEqual(rangeFor('shape.padding'), [0, 0.3])
  assert.deepEqual(rangeFor('cell.size'), [1, 0])
  assert.deepEqual(rangeFor('cell.opacity'), [1, 0])
})

test('T203: the response trims stay sparse and clamped', () => {
  assert.deepEqual(clampRowSignal({ threshold: 2, attack: -1, release: 0.2 }), { threshold: 1, attack: 0, release: 0.2 })
  assert.deepEqual(clampRowSignal(undefined), {})
  assert.deepEqual(clampRowSignal({ threshold: Number.NaN }), {})
  assert.deepEqual(clampRowSignal({ autoGain: false }), { autoGain: false }, 'the auto gain switch survives')
  const row = makePresetRow('r1', path, 'dB', { signal: { threshold: 0.3 } })
  assert.deepEqual(row.signal, { threshold: 0.3 })
})

test('band and sensitivity clamp into their declared units', () => {
  assert.deepEqual(clampBand([3000, 100]), [100, 3000])
  assert.deepEqual(clampBand([-5, 99999]), [20, 20000])
  assert.deepEqual(makePresetRow('r2', path, 'Bass', { sensitivity: 500 }).sensitivity, 100)
  assert.deepEqual(makePresetRow('r3', path, 'Bass', { sensitivity: -20 }).sensitivity, 0)
})

test('depth is signed and clamped in the target own unit', () => {
  assert.deepEqual(depthSpanFor('cell.offsetX'), [-12, 12])
  assert.deepEqual(depthSpanFor('cell.rotation'), [-180, 180])
  assert.deepEqual(depthSpanFor('cell.opacity'), [-1, 1])
  assert.deepEqual(depthSpanFor('shape.goop'), [-1, 1])
  assert.equal(clampDepthFor('cell.rotation', 400), 180)
  assert.equal(clampDepthFor('cell.rotation', -400), -180)
  assert.equal(clampDepthFor('cell.offsetY', -3), -3)
  assert.equal(makePresetRow('r4', path, 'dB', { depth: 40 }).depth, 1.5, 'size depth stays inside its span')
})

test('a parameter belongs to one row per layer, an audio preset can serve many', () => {
  const a = makePresetRow('a', path, 'dB')
  const b = makePresetRow('b', path, 'dB')
  assert.equal(rowTarget(a), null)
  assert.equal(targetTaken([a, b], 'a', 'cell.size'), false)

  const target = makePresetRow('t', path, 'dB', {
    modulations: [{
      id: 'm1', target: 'cell.size', source: 'dB', enabled: true,
      reactivity: { response: 0.2, range: [0, 1], force: 0.75, curve: 'linear' },
    }],
  })
  assert.equal(rowTarget(target), 'cell.size')
  assert.equal(rowTargetKey(target), 'cell.size')
  assert.equal(targetTaken([target, b], 'b', 'cell.size'), true)
  assert.equal(targetTaken([target, b], 'b', 'cell.padding'), false)
  assert.equal(targetTaken([target, b], 'b', 'cell.size', 'cells'), false, 'a group row is another layer')
  assert.equal(targetTaken([target, b], 'b', 'cell.size', 'shape'), true)
})

test('effect targets key as effect.param and stay unique', () => {
  const effect = makePresetRow('e', path, 'dB', {
    modulations: [{
      id: 'e1', target: { effect: 'dancing', param: 'radius' }, source: 'db', enabled: true,
      reactivity: { response: 0.2, range: [0, 1], force: 0.75, curve: 'linear' },
    }],
    effectScope: 'shape',
  })
  assert.equal(rowEffectParam(effect), 'radius')
  assert.equal(rowTargetKey(effect), 'dancing.radius')
  assert.equal(targetTaken([effect], 'other', 'dancing.radius'), true)
  assert.equal(effect.effectScope, 'shape')
})

test('the legacy cell.offset alias keys as cell.offsetX', () => {
  const offset = makePresetRow('o', path, 'dB', {
    modulations: [{
      id: 'o1', target: 'cell.offset', source: 'dB', enabled: true,
      reactivity: { response: 0.2, range: [0, 1], force: 0.75, curve: 'linear' },
    }],
  })
  assert.equal(rowTargetKey(offset), 'cell.offsetX')
  assert.equal(targetTaken([offset], 'other', 'cell.offsetX'), true)
  assert.equal(targetTaken([offset], 'other', 'cell.offset'), true)
})

test('row-owned cell groups toggle without aliasing the caller state', () => {
  const first = toggleRowCell([], { x: 2, y: 3 })
  assert.deepEqual(first, [{ x: 2, y: 3 }])
  assert.deepEqual(toggleRowCell(first, { x: 2, y: 3 }), [])
  first[0].x = 9
  assert.equal(toggleRowCell([], { x: 2, y: 3 })[0].x, 2)
})

test('rowTargetLabel reads the layer and the cell count', () => {
  assert.equal(rowTargetLabel(makePresetRow('s', path, 'dB')), 'Whole Shape')
  assert.equal(rowTargetLabel(makePresetRow('c', path, 'dB', { scope: 'cells' })), 'Cells')
  assert.equal(rowTargetLabel(makePresetRow('c2', path, 'dB', { scope: 'cells', cells: [{ x: 1, y: 1 }, { x: 2, y: 2 }] })), 'Cells (2)')
})

test('validation names only the real problem', () => {
  assert.deepEqual(validatePresetRow(makePresetRow('ok', path, 'dB')), [])
  const broken = makePresetRow('bad', { scene: '', element: '', param: '' }, '')
  assert.deepEqual(validatePresetRow(broken), ['missing scene', 'missing element', 'missing parameter', 'missing source preset'])
  const bad = makePresetRow('bad', path, 'dB')
  bad.sensitivity = 120
  bad.depth = Number.NaN
  bad.reactivity = { response: 2, curve: 'nope' as never }
  bad.band = [50000, 10]
  bad.analysis = { ...bad.analysis, snapHoldMs: 5000 }
  assert.deepEqual(validatePresetRow(bad), [
    'sensitivity outside 0..100', 'depth is not finite', 'response outside 0..1',
    'unknown reactivity curve', 'band outside 20..20000', 'snap hold outside 50..1000 ms',
  ])
})
