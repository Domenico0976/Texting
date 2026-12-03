import test from 'node:test'
import assert from 'node:assert/strict'
import { CELL_TARGETS, CELL_TARGET_CONTRACTS, SHAPE_TARGETS, targetsForScope } from './modulation-catalog.ts'
import { PROPERTY_PATHS } from './modulation.ts'

test('the user catalogue is disjoint and excludes legacy aliases', () => {
  const shape = new Set<string>(SHAPE_TARGETS)
  const cells = new Set<string>(CELL_TARGETS)
  assert.equal([...shape].some((t) => cells.has(t)), false)
  assert.equal(cells.has('cell.size'), true)
  assert.equal(cells.has('cell.offset'), false)
  assert.equal(cells.has('cell.scale'), false)
  assert.equal(cells.has('cell.cornerRadius'), false)
  assert.deepEqual([...new Set(PROPERTY_PATHS)].filter((t) => !shape.has(t) && !cells.has(t)).sort(), [
    'cell.attractionRange', 'cell.cornerRadius', 'cell.diagAttraction', 'cell.offset', 'cell.orthoAttraction', 'cell.scale',
  ])
})

test('every exposed Cells target declares its real visual behavior', () => {
  for (const target of CELL_TARGETS) assert.equal(CELL_TARGET_CONTRACTS[target].requiresInk, true, target)
  for (const target of Object.keys(CELL_TARGET_CONTRACTS)) assert.equal(PROPERTY_PATHS.includes(target as never), true, target)
})

test('scope selects the right catalogue', () => {
  assert.equal(targetsForScope('shape').includes('shape.size'), true)
  assert.equal(targetsForScope('shape').includes('shape.joinAttack'), true)
  assert.equal(targetsForScope('shape').includes('shape.joinRelease'), true)
  assert.equal(targetsForScope('shape').includes('cell.scale'), false)
  assert.equal(targetsForScope('cells').includes('cell.size'), true)
  assert.equal(targetsForScope('cells').includes('cell.scale'), false)
  assert.equal(targetsForScope('cells').includes('shape.size'), false)
})
