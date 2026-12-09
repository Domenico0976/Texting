// analysis.test.ts — T144: the frame carries band levels and onset counters.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EMPTY_ANALYSIS, frameBandOf, frameOnsetOf, isFullBand } from './analysis.ts'

const bands = { low: 0.9, mid: 0.5, high: 0.1 }

test('a binding band maps to one of the frame bands by centre', () => {
  assert.equal(frameBandOf(bands, [40, 120]), 0.9, 'kick band -> low')
  assert.equal(frameBandOf(bands, [600, 1200]), 0.5, 'vocal band -> mid')
  assert.equal(frameBandOf(bands, [6000, 20000]), 0.1, 'hi-hat band -> high')
})

test('the default wide band is detected, so dB keeps the whole-track level', () => {
  assert.equal(isFullBand([20, 20000]), true)
  assert.equal(isFullBand(undefined), true)
  assert.equal(isFullBand([40, 120]), false)
  assert.equal(isFullBand([20000, 40]), false, 'reversed input is normalised')
})

test('onsets map like the engine onsetBand', () => {
  const onsets = { kick: 1, snare: 2, hihat: 3, low: 4 }
  assert.equal(frameOnsetOf(onsets, 'kick'), 1)
  assert.equal(frameOnsetOf(onsets, 'snare'), 2)
  assert.equal(frameOnsetOf(onsets, 'hihat'), 3)
  assert.equal(frameOnsetOf(onsets, 'low-freq'), 4)
  assert.equal(frameOnsetOf(onsets, 'db'), 1, 'unknown sources fall back to kick')
})

test('the empty frame carries zero bands and onsets', () => {
  assert.deepEqual(EMPTY_ANALYSIS.bands, { low: 0, mid: 0, high: 0 })
  assert.deepEqual(EMPTY_ANALYSIS.onsets, { kick: 0, snare: 0, hihat: 0, low: 0 })
})
