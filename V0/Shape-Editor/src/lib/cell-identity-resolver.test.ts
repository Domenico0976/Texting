import test from 'node:test'
import assert from 'node:assert/strict'
import { createCellIdentity, ensureCellId, moveGridWithIdentity } from './cell-identity.ts'
import { defaultCellGlobals, resolveCellFrames } from './cell-field.ts'
import { pruneOverrides } from './cell-overrides.ts'

const seeds = (values: Float32Array, ids: Int32Array, cols: number, rows: number, stride = 64) => {
  const out: { id: number; x: number; y: number; fill: number }[] = []
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * stride + x
    if (values[i] > 0.5 && ids[i] > 0) out.push({ id: ids[i], x, y, fill: values[i] })
  }
  return out
}

test('a cell override follows its identity through movement and resolves at the destination', () => {
  const grid = createCellIdentity(64)
  const values = new Float32Array(64 * 64)
  values[3 * 64 + 3] = 1
  const id = ensureCellId(grid, 3 * 64 + 3)
  const overrides = new Map([[id, { size: 1.2 }]])

  const moved = moveGridWithIdentity(values, grid, 15, 15, [{ x: 3, y: 3 }], { dx: 1, dy: 0, wrapX: false, wrapY: false })
  const alive = [...moved.ids].filter((value) => value > 0)
  const pruned = pruneOverrides(overrides, alive)
  const cells = resolveCellFrames({ globals: defaultCellGlobals(), overrides: pruned, audio: new Map(), cells: seeds(moved.values, moved.ids, 15, 15) })

  assert.equal(cells.length, 1)
  assert.equal(cells[0].x, 4)
  assert.equal(cells[0].id, id)
  assert.equal(cells[0].size, 1.2)
})

test('a collision keeps the static identity and prunes the lost moving override', () => {
  const grid = createCellIdentity(64)
  const values = new Float32Array(64 * 64)
  values[3 * 64 + 3] = 1
  values[3 * 64 + 4] = 1
  const movingId = ensureCellId(grid, 3 * 64 + 3)
  const staticId = ensureCellId(grid, 3 * 64 + 4)
  const overrides = new Map([[movingId, { size: 1.2 }], [staticId, { size: 0.8 }]])

  const moved = moveGridWithIdentity(values, grid, 15, 15, [{ x: 3, y: 3 }], { dx: 1, dy: 0, wrapX: false, wrapY: false })
  const alive = [...moved.ids].filter((value) => value > 0)
  const pruned = pruneOverrides(overrides, alive)
  const cells = resolveCellFrames({ globals: defaultCellGlobals(), overrides: pruned, audio: new Map(), cells: seeds(moved.values, moved.ids, 15, 15) })

  assert.equal(pruned.has(movingId), false)
  assert.equal(pruned.has(staticId), true)
  assert.equal(cells.length, 1)
  assert.equal(cells[0].id, staticId)
  assert.equal(cells[0].size, 0.8)
})
