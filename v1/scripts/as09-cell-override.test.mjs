import assert from 'node:assert/strict'
import test from 'node:test'
import { ELEMENT_IDENTITY, composeElementTransform } from '../src/canvas/lib/element-transform.ts'
import { resolveCellTransform } from '../src/canvas/lib/cell-override.ts'

const element = (delta) => composeElementTransform(ELEMENT_IDENTITY, delta)

test('A2: amount 0 keeps the cell at its base and suppresses the element offset', () => {
  const moved = element({ offsetX: 2, offsetY: -1 })
  const cell = resolveCellTransform(moved, { offsetX: 0, offsetY: 0, amount: 0 })
  assert.equal(cell.offsetX, 0)
  assert.equal(cell.offsetY, 0)
  assert.equal(cell.sampleShiftX, 2)
  assert.equal(cell.sampleShiftY, -1)
})

test('A3: half amount uses half of the cell delta, not half of the element', () => {
  const moved = element({ offsetX: 2 })
  const cell = resolveCellTransform(moved, { offsetX: 1, amount: 0.5 })
  assert.equal(cell.offsetX, 0.5)
  assert.equal(cell.sampleShiftX, 1.5)
})

test('A4: offset is absolute while rotation and scale are additive and opacity multiplies', () => {
  const moved = element({ offsetX: 2, rotation: 30, scale: 0.4, opacity: -0.2 })
  const cell = resolveCellTransform(moved, {
    offsetX: 1, rotation: 15, scale: 0.2, opacity: 0.5, amount: 1,
  })
  assert.equal(cell.offsetX, 1)
  assert.equal(cell.rotation, 45)
  assert.ok(Math.abs(cell.scale - 1.6) < 1e-12)
  assert.ok(Math.abs(cell.opacity - 0.4) < 1e-12)
})

test('an unselected axis inherits the element; only a present override owns the axis', () => {
  const moved = element({ offsetX: 2, offsetY: 3 })
  const cell = resolveCellTransform(moved, { offsetX: 0 })
  assert.equal(cell.offsetX, 0)
  assert.equal(cell.offsetY, 3)
  assert.equal(cell.offsetXOverride, true)
  assert.equal(cell.offsetYOverride, false)
  assert.equal(cell.sampleShiftX, 2)
  assert.equal(cell.sampleShiftY, 0)
})

test('no override returns the element transform unchanged and no sample shift', () => {
  const moved = element({ offsetX: 1, offsetY: -2, rotation: 12, scale: 0.5, opacity: -0.2 })
  const cell = resolveCellTransform(moved)
  assert.equal(cell.offsetX, 1)
  assert.equal(cell.offsetY, -2)
  assert.equal(cell.rotation, 12)
  assert.equal(cell.scale, 1.5)
  assert.equal(cell.opacity, 0.8)
  assert.equal(cell.sampleShiftX, 0)
  assert.equal(cell.sampleShiftY, 0)
})
