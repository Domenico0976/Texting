import test from 'node:test'
import assert from 'node:assert/strict'
import { axisOffsets, brushCells, brushSide } from './brush-cells.ts'

const base = { x: 2, y: 2, cols: 6, rows: 6 }

test('the side follows the doubling ladder, minimum 1', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 8, 9].map(brushSide), [1, 1, 2, 4, 4, 4, 8, 8])
})

test('size 1 is the pointed quadrant only', () => {
  assert.deepEqual(brushCells({ ...base, fx: 0.9, fy: 0.1, size: 1 }), [{ x: 2, y: 2 }])
})

test('the block is concentric: odd sides are symmetric', () => {
  assert.deepEqual(axisOffsets(1, 0.9), [0])
  assert.deepEqual(axisOffsets(3, 0.9), [-1, 0, 1])
})

test('even sides put the extra cell on the pointer side, per axis', () => {
  assert.deepEqual(axisOffsets(2, 0.9), [0, 1])
  assert.deepEqual(axisOffsets(2, 0.1), [-1, 0])
  // size 2 with the pointer toward the top right: a 2x2 block
  assert.deepEqual(brushCells({ ...base, fx: 0.9, fy: 0.9, size: 2 }), [
    { x: 2, y: 2 }, { x: 3, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 3 },
  ])
  // pointer toward the bottom left: the block flips to the other side
  assert.deepEqual(brushCells({ ...base, fx: 0.1, fy: 0.1, size: 2 }), [
    { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 2 },
  ])
})

test('size 4 is a 4x4 block around the origin', () => {
  const cells = brushCells({ ...base, fx: 0.9, fy: 0.9, size: 4 })
  assert.equal(cells.length, 16)
  assert.deepEqual(cells[0], { x: 1, y: 1 })
  assert.deepEqual(cells[cells.length - 1], { x: 4, y: 4 })
})

test('cells outside the grid are dropped, never wrapped', () => {
  assert.deepEqual(brushCells({ ...base, x: 0, y: 0, fx: 0.1, fy: 0.1, size: 2 }), [{ x: 0, y: 0 }])
})
