import test from 'node:test'
import assert from 'node:assert/strict'
import { clearCellId, createCellIdentity, ensureCellId, moveGridWithIdentity, syncCellIdentities } from './cell-identity.ts'

test('a filled cell receives one stable id and an empty cell keeps id zero', () => {
  const grid = createCellIdentity(64)
  assert.equal(grid.ids.length, 64 * 64)
  assert.equal(grid.ids[3 * 64 + 3], 0)
  assert.equal(ensureCellId(grid, -1), 0)
  assert.equal(ensureCellId(grid, 1.5), 0)
  assert.equal(ensureCellId(grid, grid.ids.length), 0)

  const first = ensureCellId(grid, 3 * 64 + 3)
  assert.equal(first, 1)
  assert.equal(ensureCellId(grid, 3 * 64 + 3), first)
  assert.equal(ensureCellId(grid, 4 * 64 + 3), 2)

  clearCellId(grid, 3 * 64 + 3)
  assert.equal(grid.ids[3 * 64 + 3], 0)
  assert.equal(ensureCellId(grid, 3 * 64 + 3), 3, 'a newly refilled cell is a new identity')
})

test('movement carries fill and identity together with stride 64', () => {
  const grid = createCellIdentity(64)
  const values = new Float32Array(64 * 64)
  values[3 * 64 + 3] = 1
  const id = ensureCellId(grid, 3 * 64 + 3)

  const moved = moveGridWithIdentity(values, grid, 15, 15, [{ x: 3, y: 3 }], { dx: 1, dy: 0, wrapX: false, wrapY: false })

  assert.equal(values[3 * 64 + 3], 1, 'input fill is not mutated')
  assert.equal(grid.ids[3 * 64 + 3], id, 'input identity is not mutated')
  assert.equal(moved.values[3 * 64 + 3], 0)
  assert.equal(moved.values[3 * 64 + 4], 1)
  assert.equal(moved.ids[3 * 64 + 3], 0)
  assert.equal(moved.ids[3 * 64 + 4], id)
  assert.deepEqual(moved.moved, [{ id, from: { x: 3, y: 3 }, to: { x: 4, y: 3 }, placed: true }])
})

test('a moving cell does not replace the identity of static destination ink', () => {
  const grid = createCellIdentity(64)
  const values = new Float32Array(64 * 64)
  values[3 * 64 + 3] = 1
  values[3 * 64 + 4] = 1
  const movingId = ensureCellId(grid, 3 * 64 + 3)
  const staticId = ensureCellId(grid, 3 * 64 + 4)

  const moved = moveGridWithIdentity(values, grid, 15, 15, [{ x: 3, y: 3 }], { dx: 1, dy: 0, wrapX: false, wrapY: false })

  assert.equal(moved.values[3 * 64 + 3], 0)
  assert.equal(moved.values[3 * 64 + 4], 1)
  assert.equal(moved.ids[3 * 64 + 3], 0)
  assert.equal(moved.ids[3 * 64 + 4], staticId)
  assert.equal(moved.moved[0].id, movingId)
  assert.equal(moved.moved[0].placed, false)
})

test('wrapped movement keeps the same identity on the opposite edge', () => {
  const grid = createCellIdentity(64)
  const values = new Float32Array(64 * 64)
  values[14 * 64 + 14] = 1
  const id = ensureCellId(grid, 14 * 64 + 14)

  const moved = moveGridWithIdentity(values, grid, 15, 15, [{ x: 14, y: 14 }], { dx: 1, dy: -1, wrapX: true, wrapY: true })

  assert.equal(moved.ids[14 * 64 + 14], 0)
  assert.equal(moved.ids[13 * 64 + 0], id)
  assert.deepEqual(moved.moved[0].to, { x: 0, y: 13 })
})

test('identity follows target fill immediately and clears only after the fade leaves', () => {
  const grid = createCellIdentity(64)
  const target = new Float32Array(64 * 64)
  const fill = new Float32Array(64 * 64)
  const i = 3 * 64 + 3

  target[i] = 1; fill[i] = 0.1
  assert.equal(syncCellIdentities(grid, target, fill, 15, 15), true)
  const id = grid.ids[i]
  assert.ok(id > 0)

  target[i] = 0; fill[i] = 0.6
  assert.equal(syncCellIdentities(grid, target, fill, 15, 15), false)
  assert.equal(grid.ids[i], id)

  fill[i] = 0.4
  assert.equal(syncCellIdentities(grid, target, fill, 15, 15), false)
  assert.equal(grid.ids[i], id)

  fill[i] = 0
  assert.equal(syncCellIdentities(grid, target, fill, 15, 15), true)
  assert.equal(grid.ids[i], 0)

  target[i] = 1
  syncCellIdentities(grid, target, fill, 15, 15)
  assert.ok(grid.ids[i] > id)
})
