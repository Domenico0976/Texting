// element-anim.test.ts — T161: the glide and the crossfade are pure and deterministic.
import test from 'node:test'
import assert from 'node:assert/strict'
import { relaxValue, stepDisplayFade, type FadeEntry } from './element-anim.ts'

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

test('stepDisplayFade fades a re-landed cell out while the new one fades in', () => {
  const first = stepDisplayFade(new Map(), new Map([[7, 'a']]), 0.25)
  assert.equal(first.get(7)?.fade, 0.25, 'a new cell starts at one step, not at full')
  let state: ReadonlyMap<number, FadeEntry<string>> = first
  state = stepDisplayFade(state, new Map([[7, 'a']]), 0.25)
  assert.equal(state.get(7)?.fade, 0.5)
  // the cell re-lands on 8: 7 becomes a ghost, 8 starts fading in
  state = stepDisplayFade(state, new Map([[8, 'b']]), 0.25)
  assert.equal(state.get(7)?.fade, 0.25, 'the old position keeps fading out')
  assert.equal(state.get(7)?.cell, 'a', 'with its last appearance')
  assert.equal(state.get(8)?.fade, 0.25, 'the new position fades in')
})

test('stepDisplayFade is a fixed point at rest and drops finished ghosts', () => {
  let state: ReadonlyMap<number, FadeEntry<string>> = new Map([[3, { cell: 'x', fade: 1 }]])
  for (let i = 0; i < 10; i++) state = stepDisplayFade(state, new Map([[3, 'x']]), 0.2)
  assert.deepEqual([...state.entries()], [[3, { cell: 'x', fade: 1 }]], 'no drift at rest')
  // a ghost dies after enough steps and never comes back
  state = stepDisplayFade(state, new Map(), 0.2)
  assert.equal(state.has(3), true)
  for (let i = 0; i < 10; i++) state = stepDisplayFade(state, new Map(), 0.2)
  assert.equal(state.size, 0)
})
