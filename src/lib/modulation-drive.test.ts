import test from 'node:test'
import assert from 'node:assert/strict'
import { legacySizeDrive } from './modulation-drive.ts'

test('a preset row disables the legacy scale drive', () => {
  assert.deepEqual(legacySizeDrive({ hasRowMod: true, shapeOn: false, audioActive: true, amount: 0.8 }), { cell: 0, shape: 0 })
  assert.deepEqual(legacySizeDrive({ hasRowMod: true, shapeOn: true, audioActive: true, amount: 0.8 }), { cell: 0, shape: 0 })
})

test('without a row the legacy size still drives the selected scope', () => {
  assert.deepEqual(legacySizeDrive({ hasRowMod: false, shapeOn: false, audioActive: true, amount: 0.4 }), { cell: 0.4, shape: 0 })
  assert.deepEqual(legacySizeDrive({ hasRowMod: false, shapeOn: true, audioActive: true, amount: 0.4 }), { cell: 0, shape: 0.4 })
  assert.deepEqual(legacySizeDrive({ hasRowMod: false, shapeOn: true, audioActive: false, amount: 0.4 }), { cell: 0, shape: 0 })
})
