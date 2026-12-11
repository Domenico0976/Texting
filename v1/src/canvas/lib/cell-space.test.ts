import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalCell, extendedExtent, NO_MOTION, placeRolledCell, projectMotion, rollCell, shiftCell, touchesWindow, windowCellOf } from './cell-space.ts'

const cols = 5, rows = 4

test('the extended domain is one grid copy per side', () => {
  assert.equal(extendedExtent(5), 15)
  assert.equal(extendedExtent(4), 12)
  assert.equal(extendedExtent(0), 3)
})

test('window cells are canonical already', () => {
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    assert.deepEqual(canonicalCell({ x, y }, cols, rows), { x, y })
  }
})

test('the apron is addressable on every side', () => {
  assert.deepEqual(canonicalCell({ x: -1, y: -1 }, cols, rows), { x: -1, y: -1 })
  assert.deepEqual(canonicalCell({ x: cols, y: rows }, cols, rows), { x: cols, y: rows })
  assert.deepEqual(canonicalCell({ x: -cols, y: -rows }, cols, rows), { x: -cols, y: -rows })
})

test('the domain is periodic at 3x the grid', () => {
  assert.deepEqual(canonicalCell({ x: 2 * cols, y: 2 * rows }, cols, rows), { x: -cols, y: -rows })
  assert.deepEqual(canonicalCell({ x: 3 * cols, y: 3 * rows }, cols, rows), { x: 0, y: 0 })
  assert.deepEqual(shiftCell({ x: 1, y: 2 }, 3 * cols, 3 * rows, cols, rows), { x: 1, y: 2 })
})

test('windowCellOf separates the scene from the apron', () => {
  assert.deepEqual(windowCellOf({ x: 0, y: 0 }, cols, rows), { x: 0, y: 0 })
  assert.deepEqual(windowCellOf({ x: cols - 1, y: rows - 1 }, cols, rows), { x: cols - 1, y: rows - 1 })
  assert.equal(windowCellOf({ x: -1, y: 0 }, cols, rows), null)
  assert.equal(windowCellOf({ x: 0, y: rows }, cols, rows), null)
  assert.equal(windowCellOf({ x: cols, y: 0 }, cols, rows), null)
  // a full lap returns to the window; the apron one step left stays in the left copy
  assert.deepEqual(windowCellOf({ x: cols - 1 + 3 * cols, y: 0 }, cols, rows), { x: cols - 1, y: 0 })
  assert.equal(windowCellOf({ x: -1 + 3 * cols, y: 0 }, cols, rows), null)
})

test('touchesWindow counts the fractional overlap at the border', () => {
  assert.equal(touchesWindow({ x: -0.5, y: 0 }, cols, rows), true)
  assert.equal(touchesWindow({ x: -1, y: 0 }, cols, rows), false)
  assert.equal(touchesWindow({ x: cols - 0.5, y: 0 }, cols, rows), true)
  assert.equal(touchesWindow({ x: cols, y: 0 }, cols, rows), false)
})

test('shiftCell moves in the extended domain and snaps to whole cells', () => {
  assert.deepEqual(shiftCell({ x: 0, y: 0 }, -1, 0, cols, rows), { x: -1, y: 0 })
  assert.deepEqual(shiftCell({ x: cols - 1, y: 0 }, 1, 0, cols, rows), { x: cols, y: 0 })
  assert.deepEqual(shiftCell({ x: 0, y: 0 }, 0.7, -0.2, cols, rows), { x: 0, y: 0 })
})

test('projectMotion: a free axis follows the pan, an owned one cancels it', () => {
  const pan = { x: 2, y: -1 }
  const none = projectMotion({ x: 2, y: 3 }, NO_MOTION, pan, { x: false, y: false }, cols, rows)
  assert.deepEqual(none, { x: 4, y: 2 })
  const owned = projectMotion({ x: 2, y: 3 }, { dx: 1, dy: 0, maskX: true, maskY: false, wrapX: false, wrapY: false }, pan, { x: false, y: false }, cols, rows)
  assert.deepEqual(owned, { x: 3, y: 2 }, 'X is the cell offset, Y still the pan')
})

test('projectMotion wraps only the axes that roll', () => {
  const pan = { x: 0, y: 0 }
  const out = projectMotion({ x: 4, y: 4 }, { dx: 1, dy: 1, maskX: true, maskY: true, wrapX: true, wrapY: false }, pan, { x: false, y: false }, cols, rows)
  assert.deepEqual(out, { x: 0, y: 5 }, 'X rolled, Y exited into the apron')
  const element = projectMotion({ x: 4, y: 4 }, NO_MOTION, { x: 1, y: 0 }, { x: true, y: false }, cols, rows)
  assert.deepEqual(element, { x: 0, y: 4 }, 'the element wrap applies to free axes')
})

test('without wrap the whole offset is a shift and the index never moves', () => {
  assert.deepEqual(rollCell(4, 1, false, 5), { index: 4, shift: 1 })
  assert.deepEqual(rollCell(4, -2.5, false, 5), { index: 4, shift: -2.5 })
})

test('placeRolledCell relocates only the axes a looped row owns', () => {
  const base = { x: 4, y: 3, offsetX: 1, offsetY: 0.5, offsetMaskX: 1, offsetMaskY: 1 }
  // no wrap: the cell keeps its index and the whole offset is a shift (it may exit)
  assert.deepEqual(placeRolledCell(base, 5, 4), {
    cell: base, rolledX: false, rolledY: false,
  })
  // wrap on X only: X is relocated and leaves the fraction, Y is untouched
  const wrapped = placeRolledCell({ ...base, offsetWrapX: 1 }, 5, 4)
  assert.deepEqual(wrapped, {
    cell: { ...base, x: 0, offsetX: 0, offsetWrapX: 1 }, rolledX: true, rolledY: false,
  })
  // fractional roll keeps the fraction on the relocated index
  const fractional = placeRolledCell({ ...base, offsetX: 1.25, offsetWrapX: 1, offsetWrapY: 1 }, 5, 4)
  assert.deepEqual(fractional.cell, { ...base, x: 0, offsetX: 0.25, y: 3, offsetY: 0.5, offsetWrapX: 1, offsetWrapY: 1 })
  assert.equal(fractional.rolledX, true)
  assert.equal(fractional.rolledY, true)
})

test('with wrap the index rolls and only the fraction stays a shift', () => {
  assert.deepEqual(rollCell(4, 1, true, 5), { index: 0, shift: 0 })
  assert.deepEqual(rollCell(0, -1, true, 5), { index: 4, shift: 0 })
  assert.deepEqual(rollCell(4, 0.5, true, 5), { index: 4, shift: 0.5 })
  assert.deepEqual(rollCell(1, -2.5, true, 5), { index: 3, shift: 0.5 })
  // a full lap is the identity
  assert.deepEqual(rollCell(2, 5, true, 5), { index: 2, shift: 0 })
})
