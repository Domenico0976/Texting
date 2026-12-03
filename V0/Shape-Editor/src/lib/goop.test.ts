import test from 'node:test'
import assert from 'node:assert/strict'
import { goopMorph, isGoopCell, joinRamp, sharedGoop, sideReach, smoothUnion, vertexRadius, type GoopCell } from './goop.ts'

const cell = (over: Partial<GoopCell> = {}): GoopCell => ({
  fill: 1, opacity: 1, diameter: 0.5, force: 0.8, decay: 0.2, pinch: 0.3, ...over,
})

test('only filled, visible cells participate in shared goop', () => {
  assert.equal(isGoopCell(cell({ fill: 0.49 })), false)
  assert.equal(isGoopCell(cell({ fill: 0.51 })), true)
  assert.equal(isGoopCell(cell({ opacity: 0 })), false)
})

test('a shared junction averages every occupied cell without empty-side propensity', () => {
  const shared = sharedGoop([cell(), cell({ diameter: 1, force: 0.4 })])
  assert.ok(Math.abs(shared.diameter - 0.75) < 1e-9)
  assert.ok(Math.abs(shared.force - 0.6) < 1e-9)
  assert.ok(Math.abs(shared.decay - 0.2) < 1e-9)
  assert.ok(Math.abs(shared.pinch - 0.3) < 1e-9)
  assert.deepEqual(sharedGoop([cell({ fill: 0 })]), { diameter: 0, force: 0, decay: 0, pinch: 0 })
})

test('T115 the primitive never breathes with goop; only the throat grows', () => {
  assert.deepEqual(goopMorph(0), { inset: 0 })
  assert.deepEqual(goopMorph(0.45), { inset: 0 })
  assert.deepEqual(goopMorph(1), { inset: 0 })
})

test('side reach and vertex radius stay bounded and decay with force and decay', () => {
  const goop = sharedGoop([cell({ diameter: 1, force: 1, decay: 0, pinch: 0 })])
  assert.equal(sideReach(goop), 0.5)
  assert.equal(vertexRadius(goop), 0.125)
  assert.ok(sideReach({ ...goop, force: 0.5 }) < sideReach(goop))
  assert.ok(vertexRadius({ ...goop, decay: 1 }) < vertexRadius(goop))
})

test('smooth union has no dilation at either endpoint', () => {
  assert.equal(smoothUnion(0.2, 0.8, 0.4, 0, 1, 1), 0.2)
  assert.equal(smoothUnion(0.8, 0.2, 0.4, 0, 1, 1), 0.2)
  assert.ok(smoothUnion(0.2, 0.2, 0.4, 0, 1, 1) < 0.2)
})

test('the join ramp is asymmetric and stays inside 0..1', () => {
  assert.equal(joinRamp(1, 0.2, true), 1)
  assert.equal(joinRamp(1, 0.2, false), 0.2)
  assert.equal(joinRamp(2, -1, true), 1)
  assert.equal(joinRamp(2, -1, false), 0)
})
