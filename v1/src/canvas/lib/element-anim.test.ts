// element-anim.test.ts — T161/S7: the glide, the easings and the crossfade are pure and deterministic.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ANIMATION_PRESETS, DEFAULT_ANIMATION, easeAt, previewFade, relaxValue, stepPresetFade, type PresetFadeEntry } from './element-anim.ts'

test('relaxValue eases toward the target and lands exactly', () => {
  assert.equal(relaxValue(0, 1, 0.5), 0.5)
  let v = 0
  for (let i = 0; i < 200; i++) v = relaxValue(v, 1, 0.2)
  assert.equal(v, 1, 'once inside the snap window the value is exactly the target')
  assert.equal(relaxValue(1, 1, 0.5), 1)
})

test('relaxValue wraps the short way around', () => {
  // rotation 350 -> 10 on a 360 wrap: forward, not backwards through 180
  const next = relaxValue(350, 10, 0.5, 360)
  assert.ok(next > 350, `expected to move forward past 360, got ${next}`)
  assert.equal(relaxValue(4.9, 0.1, 1, 5), 5.1, 'a wrapped pan keeps counting past the grid')
})

test('every easing starts at 0 and ends exactly at 1', () => {
  for (const preset of ANIMATION_PRESETS) {
    for (const name of [preset.enter, preset.exit]) {
      assert.equal(easeAt(name, 0), 0, `${name} at 0`)
      assert.equal(easeAt(name, 1), 1, `${name} at 1`)
    }
  }
  assert.equal(easeAt('linear', 0.5), 0.5)
  assert.equal(easeAt('ease-in', 0.5), 0.25)
  assert.equal(easeAt('ease-out', 0.5), 0.75)
  // spring overshoots in the middle by design (the fade clamps it)
  assert.ok(easeAt('spring', 0.35) > 1)
})

test('stepPresetFade fades a re-landed cell out while the new one fades in', () => {
  const preset = { ...DEFAULT_ANIMATION, enter: 'linear' as const, exit: 'linear' as const, durationMs: 100 }
  const first = stepPresetFade(new Map(), new Map([[7, 'a']]), 25, preset)
  assert.equal(first.get(7)?.progress, 0.25)
  assert.equal(first.get(7)?.fade, 0.25, 'a new cell starts at one step, not at full')
  let state: ReadonlyMap<number, PresetFadeEntry<string>> = first
  state = stepPresetFade(state, new Map([[7, 'a']]), 75, preset)
  assert.equal(state.get(7)?.fade, 1, 'it lands exactly at 1')
  // the cell re-lands on 8: 7 becomes a ghost, 8 starts fading in
  state = stepPresetFade(state, new Map([[8, 'b']]), 25, preset)
  assert.equal(state.get(8)?.fade, 0.25, 'the new position fades in')
  const ghost = state.get(7)
  assert.ok(ghost && ghost.progress < 1, 'the old position starts leaving')
  assert.equal(ghost.cell, 'a', 'with its last appearance')
})

test('stepPresetFade drops a finished ghost and never brings it back', () => {
  let state: ReadonlyMap<number, PresetFadeEntry<string>> = new Map([[3, { cell: 'x', fade: 1, progress: 1 }]])
  // a displayed cell is a fixed point at rest
  for (let i = 0; i < 10; i++) state = stepPresetFade(state, new Map([[3, 'x']]), 16)
  assert.deepEqual([...state.values()], [{ cell: 'x', fade: 1, progress: 1 }], 'no drift at rest')
  state = stepPresetFade(state, new Map(), 16)
  assert.equal(state.has(3), true)
  for (let i = 0; i < 40; i++) state = stepPresetFade(state, new Map(), 16)
  assert.equal(state.size, 0)
})

test('previewFade samples the enter curve from 0 to 1', () => {
  const curve = previewFade(DEFAULT_ANIMATION, 8)
  assert.equal(curve.length, 9)
  assert.equal(curve[0], 0)
  assert.equal(curve[curve.length - 1], 1)
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i] >= curve[i - 1], 'ease-out is monotone')
})
