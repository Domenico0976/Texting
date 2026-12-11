// param-range.test.ts - T198: the range variants behind every parameter control.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clampParam, clampSpan, fillBand, fillOrigin, fillPercent, rangeKindOf, spanBand, stepParam,
} from './param-range.ts'

test('0..n is unipolar, -n..n is bipolar', () => {
  assert.equal(rangeKindOf(0, 1), 'unipolar')
  assert.equal(rangeKindOf(20, 20000), 'unipolar')
  assert.equal(rangeKindOf(-180, 180), 'bipolar')
  assert.equal(rangeKindOf(0, 0), 'unipolar')
})

test('the fill of a bipolar range grows from the centre', () => {
  assert.equal(fillOrigin(-1, 1), 0)
  assert.equal(fillOrigin(0, 1), 0)
  assert.equal(fillOrigin(20, 20000), 20)
  assert.deepEqual(fillBand(-1, -1, 1), [0, 50])
  assert.deepEqual(fillBand(0, -1, 1), [50, 50])
  assert.deepEqual(fillBand(0.5, -1, 1), [50, 75])
  assert.deepEqual(fillBand(1, -1, 1), [50, 100])
})

test('the fill of a unipolar range grows from the left', () => {
  assert.deepEqual(fillBand(0, 0, 1), [0, 0])
  assert.deepEqual(fillBand(0.25, 0, 1), [0, 25])
  assert.deepEqual(fillBand(200, 20, 20000), [0, fillPercent(200, 20, 20000)])
})

test('values are clamped and a degenerate range fills nothing', () => {
  assert.equal(clampParam(5, 0, 1), 1)
  assert.equal(clampParam(-5, 0, 1), 0)
  assert.equal(clampParam(NaN, 0, 1), 0)
  assert.equal(fillPercent(1, 2, 2), 0)
})

test('a dual span is order-agnostic and stays inside the track', () => {
  assert.deepEqual(spanBand(2, 8, 0, 10), [20, 80])
  assert.deepEqual(spanBand(8, 2, 0, 10), [20, 80])
  assert.deepEqual(clampSpan(8, 2, 0, 10), [2, 8])
  assert.deepEqual(clampSpan(-3, 20, 0, 10), [0, 10])
})

test('stepping snaps to the step and clamps at both ends', () => {
  assert.equal(stepParam(0.5, 0, 1, 0.1, 1), 0.6)
  assert.equal(stepParam(0.5, 0, 1, 0.1, -1), 0.4)
  assert.equal(stepParam(1, 0, 1, 0.1, 1), 1)
  assert.equal(stepParam(0, 0, 1, 0.1, -1), 0)
  assert.equal(stepParam(0.30000000000000004, 0, 1, 0.1, 1), 0.4)
})
