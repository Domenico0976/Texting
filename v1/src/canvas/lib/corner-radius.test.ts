// corner-radius.test.ts - T198: the four corners and the anchor rule.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  anchorCorners, cornerValue, isUniform, maxCorner, setCorner, type CornerValues,
} from './corner-radius.ts'

test('anchored edits move every corner, independent edits move one', () => {
  const start: CornerValues = [4, 8, 12, 16]
  assert.deepEqual(setCorner(start, 2, 20, true), [20, 20, 20, 20])
  assert.deepEqual(setCorner(start, 2, 20, false), [4, 8, 20, 16])
  assert.deepEqual(start, [4, 8, 12, 16], 'the input is not mutated')
})

test('linking collapses onto the active corner', () => {
  assert.deepEqual(anchorCorners([4, 8, 12, 16], 2), [12, 12, 12, 12])
  assert.deepEqual(anchorCorners([4, 8, 12, 16]), [4, 4, 4, 4])
})

test('uniformity and the max read the four values', () => {
  assert.equal(isUniform([6, 6, 6, 6]), true)
  assert.equal(isUniform([6, 6, 6, 5]), false)
  assert.equal(maxCorner([4, 8, 12, 16]), 16)
  assert.equal(cornerValue([4, 8, 12, 16], 1), 8)
})
