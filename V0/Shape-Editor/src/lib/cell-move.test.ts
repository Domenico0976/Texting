import test from 'node:test'
import assert from 'node:assert/strict'
import { moveGrid } from './cell-move.ts'

const grid = (cols: number, rows: number, cells: [number, number][]): Float32Array => {
  const values = new Float32Array(cols * rows)
  for (const [x, y] of cells) values[y * cols + x] = 1
  return values
}

const filled = (values: Float32Array): [number, number][] => {
  const out: [number, number][] = []
  values.forEach((value, index) => { if (value > 0.5) out.push([index % 5, Math.floor(index / 5)]) })
  return out
}

test('a connected pair moves together and stays adjacent in the destination data', () => {
  const result = moveGrid(grid(5, 5, [[1, 2], [2, 2]]), 5, 5, [{ x: 1, y: 2 }, { x: 2, y: 2 }], { dx: 1, dy: 0, wrapX: false, wrapY: false })
  assert.deepEqual(result.moved, [{ x: 2, y: 2 }, { x: 3, y: 2 }])
  assert.deepEqual(filled(result.values), [[2, 2], [3, 2]])
})

test('moving onto static ink preserves the static cell instead of erasing it', () => {
  const result = moveGrid(grid(5, 5, [[1, 2], [2, 2]]), 5, 5, [{ x: 1, y: 2 }], { dx: 1, dy: 0, wrapX: false, wrapY: false })
  assert.deepEqual(filled(result.values), [[2, 2]])
  assert.deepEqual(result.moved, [{ x: 2, y: 2 }])
})

test('loop wraps each axis independently and selection follows the wrapped cell', () => {
  const result = moveGrid(grid(5, 5, [[4, 0]]), 5, 5, [{ x: 4, y: 0 }], { dx: 1, dy: -1, wrapX: true, wrapY: true })
  assert.deepEqual(result.moved, [{ x: 0, y: 4 }])
  assert.deepEqual(filled(result.values), [[0, 4]])
})

test('a strided 64x64 renderer grid moves the selected texel, not a compact index', () => {
  const values = new Float32Array(64 * 64)
  values[3 * 64 + 3] = 1
  const result = moveGrid(values, 15, 15, [{ x: 3, y: 3 }], { dx: 1, dy: 0, wrapX: false, wrapY: false }, 64)
  assert.equal(values[3 * 64 + 3], 1, 'the input is not mutated')
  assert.equal(result.values[3 * 64 + 3], 0)
  assert.equal(result.values[3 * 64 + 4], 1)
  assert.deepEqual(result.moved, [{ x: 4, y: 3 }])
})

test('a non-wrapping move clamps at the grid edge', () => {
  const result = moveGrid(grid(5, 5, [[4, 4]]), 5, 5, [{ x: 4, y: 4 }], { dx: 2, dy: 2, wrapX: false, wrapY: false })
  assert.deepEqual(result.moved, [{ x: 4, y: 4 }])
  assert.deepEqual(filled(result.values), [[4, 4]])
})
