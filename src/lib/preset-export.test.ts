import test from 'node:test'
import assert from 'node:assert/strict'
import { exportPresetRows, type PresetExport } from './preset-export.ts'
import { makePresetRow } from './preset-row.ts'

test('an empty dock exports an empty scene with version 1', () => {
  const out = exportPresetRows([])
  assert.deepEqual(out, { version: 1, scene: 'Grid', rows: [] })
})

test('each exported row carries path, source, sensitivity, signed range and band', () => {
  const row = makePresetRow('r1', { scene: 'Grid', element: 'Chladni', param: 'Speed' }, 'dB')
  const out: PresetExport = exportPresetRows([row], 'Grid')
  assert.equal(out.rows.length, 1)
  assert.deepEqual(out.rows[0].path, row.path)
  assert.equal(out.rows[0].label, 'Grid / Chladni')
  assert.deepEqual(out.rows[0].modulations, [])
  assert.equal(out.rows[0].reactivity.curve, 'linear')
  assert.equal(out.rows[0].source, 'dB')
  assert.equal(out.rows[0].sensitivity, 72)
  assert.deepEqual(out.rows[0].range, [1, 0.55])
  assert.deepEqual(out.rows[0].band, [20, 20000])
  assert.equal(out.rows[0].enabled, true)
})

test('export does not alias the live row state', () => {
  const row = makePresetRow('r1', { scene: 'Grid', element: 'Glyph', param: 'Scale' }, 'Bass')
  const out = exportPresetRows([row])
  out.rows[0].range[0] = -1
  out.rows[0].band[0] = 100
  assert.equal(row.range[0], 1)
  assert.equal(row.band[0], 20)
})
