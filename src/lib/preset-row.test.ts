import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clampBand, clampRange, DEFAULT_BAND, DEFAULT_RANGE, makePresetRow, pathLabel, targetForPath,
  targetTaken, rowTarget, rowEffectParam, rowTargetKey, toggleRowCell, validatePresetRow,
  type PresetPath,
} from './preset-row.ts'

const path: PresetPath = { scene: 'Grid', element: 'Chladni', param: 'Speed' }

test('a new row joins path and source with playable defaults', () => {
  const row = makePresetRow('r1', path, 'dB')
  assert.equal(row.id, 'r1')
  assert.equal(row.presetId, 'dB')
  assert.deepEqual(row.band, DEFAULT_BAND)
  assert.deepEqual(row.range, DEFAULT_RANGE)
  assert.equal(row.sensitivity, 72)
  assert.equal(row.enabled, true)
  assert.deepEqual(row.modulations, [])
  assert.equal(row.scope, 'shape')
  assert.deepEqual(row.cells, [])
  assert.equal(row.reactivity.threshold, 0.12)
  assert.equal(pathLabel(path), 'Grid / Chladni')
  assert.equal(targetForPath({ scene: 'Grid', element: 'Glyph', param: 'Line width' }), 'grid.lineWidth')
  assert.equal(targetForPath(path), 'cell.size')
})

test('band and range clamp into their declared units', () => {
  assert.deepEqual(clampBand([3000, 100]), [100, 3000])
  assert.deepEqual(clampBand([-5, 99999]), [20, 20000])
  assert.deepEqual(clampRange([-4, 4]), [-1, 1])
  assert.deepEqual(makePresetRow('r2', path, 'Bass', { sensitivity: 500 }).sensitivity, 100)
})

test('a parameter belongs to one row, an audio preset can serve many', () => {
  const a = makePresetRow('a', path, 'dB')
  const b = makePresetRow('b', path, 'dB')
  assert.equal(rowTarget(a), null)
  assert.equal(targetTaken([a, b], 'a', 'cell.size'), false)
  const withTarget = makePresetRow('a', path, 'dB', { modulations: [{ id: 'm1', target: 'cell.size', source: 'dB', enabled: true, reactivity: { response: 0.2, range: [1, 0.55], force: 0.75, curve: 'linear' } }] })
  assert.equal(rowTarget(withTarget), 'cell.size')
  assert.equal(targetTaken([withTarget, b], 'b', 'cell.size'), true)
  assert.equal(targetTaken([withTarget, b], 'b', 'cell.padding'), false)
  const effect = makePresetRow('e', path, 'dB', { modulations: [{ id: 'e1', target: { effect: 'dancing', param: 'radius' }, source: 'db', enabled: true, reactivity: { response: 0.2, range: [1, 0.55], force: 0.75, curve: 'linear' } }], effectScope: 'shape' })
  assert.equal(rowEffectParam(effect), 'radius')
  assert.equal(rowTargetKey(effect), 'dancing.radius')
  assert.equal(targetTaken([effect, b], 'b', 'dancing.radius'), true)
  assert.equal(effect.effectScope, 'shape')
  const offsetAlias = makePresetRow('alias', path, 'dB', { modulations: [{ id: 'o1', target: 'cell.offset', source: 'dB', enabled: true, reactivity: { response: 0.2, range: [1, 0.55], force: 0.75, curve: 'linear' } }] })
  assert.equal(rowTargetKey(offsetAlias), 'cell.offsetX')
  assert.equal(targetTaken([offsetAlias, b], 'b', 'cell.offsetX'), true)
  assert.equal(targetTaken([offsetAlias, b], 'b', 'cell.offset'), true)
})

test('row-owned cell groups toggle without aliasing the caller state', () => {
  const first = toggleRowCell([], { x: 2, y: 3 })
  assert.deepEqual(first, [{ x: 2, y: 3 }])
  assert.deepEqual(toggleRowCell(first, { x: 2, y: 3 }), [])
  first[0].x = 9
  assert.equal(toggleRowCell([], { x: 2, y: 3 })[0].x, 2)
})

test('validation names only the real problem', () => {
  assert.deepEqual(validatePresetRow(makePresetRow('ok', path, 'dB')), [])
  const broken = makePresetRow('bad', { scene: '', element: '', param: '' }, '')
  assert.deepEqual(validatePresetRow(broken), ['missing scene', 'missing element', 'missing parameter', 'missing source preset'])
  const badReactivity = makePresetRow('bad-reactivity', path, 'dB', {
    reactivity: { threshold: 2, attack: -1, release: 2, response: -1, force: 2, curve: 'linear' },
  })
  assert.deepEqual(validatePresetRow(badReactivity), [
    'threshold outside 0..1', 'attack outside 0..0.5', 'release outside 0..0.5',
    'response outside 0..1', 'force outside 0..1',
  ])
})
