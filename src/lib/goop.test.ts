import test from 'node:test'
import assert from 'node:assert/strict'
import { directionalPropensity, EMPTY_PROPENSITY, joinRamp, packGoop, sharedGoop, sharedProfile, sharedStrength, writeGoopCell } from './goop.ts'

test('the per-cell goop field packs goop, profile, and strength into independent bytes', () => {
  assert.deepEqual(packGoop({ goop: 0.5, profile: 0.25, strength: 1 }), [128, 64, 255])
  const data = new Uint8Array(8)
  writeGoopCell(data, 1, { goop: 0, profile: 0.75, strength: 0.5 })
  assert.deepEqual([...data.slice(4)], [0, 191, 128, 255])
})

test('a junction uses the lowest goop declared by its filled neighbours', () => {
  assert.equal(sharedGoop([true, true, false, true], [1, 0.4, 0.9, 0.8]), 0.4)
  assert.equal(sharedGoop([false, false], [1, 1]), 0)
})

test('the strongest profile shapes the side and the weakest strength limits the union', () => {
  assert.equal(sharedProfile([true, true, true], [0.2, 0.9, 0.5]), 0.9)
  assert.equal(sharedStrength([true, true, true], [0.8, 0.3, 1]), 0.3)
})

test('a cell connects fully toward a filled neighbour and weakly toward an empty one', () => {
  const filled = (x: number, y: number) => x === 1 && y === 0
  assert.equal(directionalPropensity(1, 0, filled), 1)
  assert.equal(directionalPropensity(0, 1, filled), EMPTY_PROPENSITY)
  assert.equal(directionalPropensity(0, 0, filled), 1)
})

test('a diagonal junction needs both orthogonal neighbours to keep its style', () => {
  const half = (x: number, y: number) => x === 1 && y === 0
  assert.equal(directionalPropensity(1, 1, half), EMPTY_PROPENSITY)
  assert.equal(directionalPropensity(1, 1, () => true), 1)
  assert.ok(EMPTY_PROPENSITY > 0 && EMPTY_PROPENSITY < 1)
})

test('the join ramp is asymmetric and stays inside 0..1', () => {
  assert.equal(joinRamp(1, 0.2, true), 1)
  assert.equal(joinRamp(1, 0.2, false), 0.2)
  assert.equal(joinRamp(2, -1, true), 1)
  assert.equal(joinRamp(2, -1, false), 0)
  assert.equal(joinRamp(1, 1, true), joinRamp(1, 1, false))
})
