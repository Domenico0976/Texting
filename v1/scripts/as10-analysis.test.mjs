import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PULSE_PRESETS, bpmBeatOf, bpmBoundary, bpmConfidence, bpmLocked, bpmPhaseOf,
  clampRowAnalysis, createSnapState, pulseGateTrigger, pulseMix, stepSnap,
} from '../src/canvas/lib/analysis.ts'

test('BPM confidence falls on irregular intervals and locks on four regular ones', () => {
  const regular = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]
  const irregular = [0.1, 1.2, 0.15, 1.1, 0.12, 1.15, 0.13, 1.18]
  const a = bpmConfidence(regular)
  const b = bpmConfidence(irregular)
  assert.ok(a > b)
  assert.ok(a >= 0.6)
  assert.ok(b < 0.6)
  assert.equal(bpmLocked(a, regular.length), true)
  assert.equal(bpmLocked(b, irregular.length), false)
  assert.equal(bpmLocked(0.9, 3), false)
  assert.equal(bpmConfidence([]), 0)
})

test('BPM beat, phase and division boundaries follow the anchor', () => {
  assert.equal(bpmBeatOf(2, 0, 120), 4)
  assert.equal(bpmPhaseOf(2, 0, 120), 0)
  assert.equal(bpmPhaseOf(1.75, 0, 120), 0.5)
  assert.equal(bpmBoundary(4, '1/4'), 4)
  assert.equal(bpmBoundary(4, '1/8'), 8)
  assert.equal(bpmBoundary(4, '1/1'), 1)
  // seek re-anchors: at 10 s with anchor 10 the beat is zero, not 20
  assert.equal(bpmBeatOf(10, 10, 120), 0)
  assert.equal(bpmBeatOf(10, 9, 120), 2)
})

test('Pulse presets own the weights and the release', () => {
  assert.equal(pulseMix(0.8, 0.8, 'punchy'), 0.8)
  assert.ok(Math.abs(pulseMix(0.8, 0.8, 'soft') - 0.72) < 1e-9)
  assert.ok(PULSE_PRESETS.punchy.releaseMs < PULSE_PRESETS.default.releaseMs)
  assert.ok(PULSE_PRESETS.soft.releaseMs > PULSE_PRESETS.default.releaseMs)
})

test('Pulse gate opens on a rising edge and closes with hysteresis', () => {
  const opened = pulseGateTrigger(0.2, 0.1, false)
  assert.equal(opened.trigger, true)
  assert.equal(opened.open, true)
  const held = pulseGateTrigger(0.15, 0.1, true)
  assert.equal(held.trigger, false)
  assert.equal(held.open, true)
  const closed = pulseGateTrigger(0.05, 0.1, true)
  assert.equal(closed.open, false)
  const reopened = pulseGateTrigger(0.2, 0.1, false)
  assert.equal(reopened.trigger, true)
})

test('Snap BPM samples the level, holds for the trim, then releases; a new trigger replaces it', () => {
  const state = createSnapState()
  const base = { mode: 'bpm', beat: 0, division: '1/4', gate: 0.2, holdMs: 250, locked: true }
  assert.equal(stepSnap(state, { ...base, level: 0.4, nowMs: 1000 }).trigger, false)
  const first = stepSnap(state, { ...base, beat: 1, level: 0.72, nowMs: 1100 })
  assert.equal(first.trigger, true)
  assert.ok(Math.abs(first.held - 0.72) < 1e-9)
  const held = stepSnap(state, { ...base, beat: 1.2, level: 0.1, nowMs: 1200 })
  assert.equal(held.trigger, false)
  assert.ok(Math.abs(held.held - 0.72) < 1e-9)
  const expired = stepSnap(state, { ...base, beat: 1.3, level: 0.1, nowMs: 1400 })
  assert.equal(expired.held, 0)
  const replaced = stepSnap(state, { ...base, beat: 2, level: 0.33, nowMs: 1500 })
  assert.equal(replaced.trigger, true)
  assert.ok(Math.abs(replaced.held - 0.33) < 1e-9)
})

test('Snap BPM stays inactive without a lock; dB uses the gate with hysteresis', () => {
  const locked = createSnapState()
  const base = { mode: 'bpm', level: 0.9, beat: 4, division: '1/4', gate: 0.2, holdMs: 250, nowMs: 1000, locked: false }
  assert.equal(stepSnap(locked, base).trigger, false)

  const db = createSnapState()
  const dbBase = { mode: 'db', beat: 0, division: '1/4', holdMs: 250, nowMs: 1000, locked: true }
  assert.equal(stepSnap(db, { ...dbBase, level: 0.15, gate: 0.2 }).trigger, false)
  assert.equal(stepSnap(db, { ...dbBase, level: 0.4, gate: 0.2, nowMs: 1100 }).trigger, true)
  assert.equal(stepSnap(db, { ...dbBase, level: 0.19, gate: 0.2, nowMs: 1200 }).trigger, false)
  assert.equal(stepSnap(db, { ...dbBase, level: 0.4, gate: 0.2, nowMs: 1300 }).trigger, false)
  assert.equal(stepSnap(db, { ...dbBase, level: 0.1, gate: 0.2, nowMs: 1400 }).trigger, false)
  assert.equal(stepSnap(db, { ...dbBase, level: 0.4, gate: 0.2, nowMs: 1500 }).trigger, true)
})

test('row analysis clamps every trim into its range', () => {
  const analysis = clampRowAnalysis({
    bpmDivision: '1/8', pulsePreset: 'soft', pulseGate: 2,
    snapMode: 'db', snapDivision: '1/16', snapGate: -1, snapHoldMs: 2000,
  })
  assert.equal(analysis.bpmDivision, '1/8')
  assert.equal(analysis.pulsePreset, 'soft')
  assert.equal(analysis.pulseGate, 1)
  assert.equal(analysis.snapMode, 'db')
  assert.equal(analysis.snapDivision, '1/16')
  assert.equal(analysis.snapGate, 0)
  assert.equal(analysis.snapHoldMs, 1000)
})
