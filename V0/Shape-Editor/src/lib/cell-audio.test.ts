import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalCellAudio, cellAudioByIdentity } from './cell-audio.ts'
import type { CellModulation } from './preset-runtime.ts'

const cell = (over: Partial<CellModulation> = {}): CellModulation => ({
  scaleDelta: 0, rotationDelta: 0, alphaDelta: 0, radiusDelta: 0,
  innerRadiusDelta: 0, paddingDelta: 0, active: true,
  roundnessDelta: 0, aspectDelta: 0, goopDiameterDelta: 0,
  goopForceDelta: 0, goopDecayDelta: 0, bridgePinchDelta: 0,
  ...over,
})

test('legacy runtime channels become canonical effective-cell deltas with the correct sign', () => {
  const delta = canonicalCellAudio(cell({
    scaleDelta: 0.2, rotationDelta: 30, alphaDelta: 0.1,
    radiusDelta: 0.1, innerRadiusDelta: 0.05, paddingDelta: 0.1,
    roundnessDelta: 0.25, aspectDelta: -0.2,
  }))
  assert.equal(delta.size, -0.2)
  assert.equal(delta.rotation, 30)
  assert.equal(delta.opacity, -0.1)
  assert.ok(Math.abs(delta.roundness! - 0.05) < 1e-9)
  assert.equal(delta.innerRadius, -0.05)
  assert.equal(delta.padding, 0.1)
  assert.equal(delta.aspect, -0.2)
})

test('audio follows stable identity instead of the coordinate key after movement', () => {
  const ids = new Map([['2:3', 41], ['4:3', 42]])
  const audio = cellAudioByIdentity({ '2:3': cell({ scaleDelta: 0.2 }), '4:3': cell({ alphaDelta: 0.3 }) }, (key) => ids.get(key) ?? 0)
  assert.equal(audio.get(41)?.size, -0.2)
  assert.equal(audio.get(42)?.opacity, -0.3)
  assert.equal(audio.get(2), undefined)
})
