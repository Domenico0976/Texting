import test from 'node:test'
import assert from 'node:assert/strict'
import { CELL_TARGETS, CELL_TARGET_CONTRACTS, SHAPE_TARGETS, targetsForScope } from './modulation-catalog.ts'
import { PROPERTY_PATHS } from './modulation.ts'

test('the user catalogue is disjoint and excludes legacy aliases', () => {
  const shape = new Set<string>(SHAPE_TARGETS)
  const cells = new Set<string>(CELL_TARGETS)
  assert.equal([...shape].some((t) => cells.has(t)), false)
  assert.equal(cells.has('cell.size'), false)
  assert.equal(cells.has('cell.offset'), false)
  assert.deepEqual([...new Set(PROPERTY_PATHS)].filter((t) => !shape.has(t) && !cells.has(t)).sort(), ['cell.offset', 'cell.size'])
})

test('every exposed Cells target declares its real visual behavior', () => {
  assert.deepEqual(Object.keys(CELL_TARGET_CONTRACTS).sort(), [...CELL_TARGETS].sort())
  for (const target of CELL_TARGETS) assert.equal(CELL_TARGET_CONTRACTS[target].requiresInk, true, target)
})

test('scope selects the right catalogue', () => {
  assert.equal(targetsForScope('shape').includes('shape.size'), true)
  assert.equal(targetsForScope('shape').includes('cell.scale'), false)
  assert.equal(targetsForScope('cells').includes('cell.scale'), true)
  assert.equal(targetsForScope('cells').includes('shape.size'), false)
})
