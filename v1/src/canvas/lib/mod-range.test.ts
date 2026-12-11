// mod-range.test.ts - T202: the range-first modulation model.
import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceKnob, easeSignal, initialRange, mapRange, orderedRange } from './mod-range.ts'

test('the initial range goes from the current position to the farther end', () => {
  assert.deepEqual(initialRange(0, 0, 1), { from: 0, to: 1 })
  assert.deepEqual(initialRange(0.9, 0, 1), { from: 0.9, to: 0 }, 'closer to max: sweep down')
  assert.deepEqual(initialRange(-0.2, -1, 1), { from: -0.2, to: 1 })
  assert.deepEqual(initialRange(5, 0, 1), { from: 1, to: 0 }, 'clamped first')
})

test('the signal maps into the range, no sum with the base', () => {
  const range = { from: 10, to: 30 }
  assert.equal(mapRange(0, range), 10)
  assert.equal(mapRange(1, range), 30)
  assert.equal(mapRange(0.5, range), 20)
  // the base position is irrelevant: only the range decides
  assert.equal(mapRange(0.5, { from: -10, to: 10 }), 0)
})

test('sensitivity is the response percentage of the travel', () => {
  const range = { from: 0, to: 1 }
  assert.equal(mapRange(1, range, 0), 0, 'zero sensitivity holds the start')
  assert.equal(mapRange(1, range, 0.5), 0.5)
  assert.equal(mapRange(0.5, range, 0.5), 0.25)
  assert.equal(mapRange(1, range, 2), 1, 'clamped')
})

test('easing shapes the normalized signal', () => {
  for (const easing of ['linear', 'exp', 'spring'] as const) {
    assert.equal(easeSignal(0, easing), 0)
    assert.ok(Math.abs(easeSignal(1, easing) - 1) < 0.02, `${easing} ends at 1`)
  }
  assert.equal(easeSignal(0.5), 0.5)
  assert.ok(easeSignal(0.5, 'exp') > 0.5, 'exp rises fast')
  assert.ok(easeSignal(0.2, 'spring') >= easeSignal(0.2, 'linear') - 0.2)
})

test('a range reads as an interval even when the knobs cross', () => {
  assert.deepEqual(orderedRange({ from: 2, to: 8 }), [2, 8])
  assert.deepEqual(orderedRange({ from: 8, to: 2 }), [2, 8])
})

test('the knob advances toward its target and lands exactly', () => {
  const one = advanceKnob(0, 1, 120, 1 / 60)
  assert.ok(one > 0 && one < 1, 'moves but does not jump')
  const many = Array.from({ length: 120 }).reduce<number>((value) => advanceKnob(value, 1, 120, 1 / 60), 0)
  assert.equal(many, 1, 'after enough frames it is exactly at the target')
  assert.equal(advanceKnob(0, 1, 0, 1 / 60), 1, 'no duration: instant')
  assert.equal(advanceKnob(0.4, 0.4, 120, 1 / 60), 0.4, 'already there')
  // a longer duration moves less per frame
  assert.ok(advanceKnob(0, 1, 600, 1 / 60) < one)
})
