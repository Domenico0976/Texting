import test from 'node:test'
import assert from 'node:assert/strict'
import { baseFromLive, liveValue } from './modulated-row.ts'

test('the knob tracks live clamped to the slider range', () => {
  assert.equal(liveValue(0.5, 0.2, 0, 1), 0.7)
  assert.equal(liveValue(0.9, 0.5, 0, 1), 1)
  assert.equal(liveValue(0.1, -0.5, 0, 1), 0)
  assert.equal(liveValue(0.5, 0, undefined, undefined), 0.5)
})

test('dragging the live knob preserves the offset on the base', () => {
  const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ~= ${expected}`)
  near(baseFromLive(0.7, 0.2, 0, 1), 0.5)
  near(baseFromLive(1, 0.5, 0, 1), 0.5)
  near(baseFromLive(0, -0.5, 0, 1), 0.5)
})

test('live and base round-trip without modulation', () => {
  assert.equal(liveValue(0.44, 0, 0, 1), 0.44)
  assert.equal(baseFromLive(0.44, 0, 0, 1), 0.44)
})
