import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DANCING_DEFAULTS,
  EFFECT_PARAMS,
  EFFECT_SPAN,
  PROPERTY_SPAN,
  composeValue,
  dancingOf,
  deltaFor,
  deltaForEffect,
  defaultCeiling,
  duplicateTargets,
  modulateDancing,
  modulationFromConfig,
  moveSign,
  spanFor,
  targetKey,
  validateModulations,
  type Modulation,
} from './modulation.ts'

const mod = (over: Partial<Modulation> = {}): Modulation => ({
  id: 'm1',
  target: 'cell.size',
  source: 'pulse',
  enabled: true,
  reactivity: { response: 0.2, range: [1, 0.55], force: 0.75, curve: 'linear' },
  ...over,
})

test('a target key is stable for properties and effects', () => {
  assert.equal(targetKey('cell.size'), 'cell.size')
  assert.equal(targetKey({ effect: 'dancing', param: 'amount' }), 'effect:dancing.amount')
})

test('one modulation per target: the second binding on a path is a defect', () => {
  assert.deepEqual(duplicateTargets([mod(), mod({ id: 'm2', target: 'cell.padding' })]), [])
  assert.deepEqual(duplicateTargets([mod(), mod({ id: 'm2' })]), ['cell.size'])
  // disabled does not make it legal: two rows on one path is ambiguous in the panel
  assert.deepEqual(duplicateTargets([mod(), mod({ id: 'm2', enabled: false })]), ['cell.size'])
  // two effects may share a param name, as long as the effect differs
  assert.deepEqual(
    duplicateTargets([
      mod({ target: { effect: 'dancing', param: 'amount' } }),
      mod({ id: 'm2', target: { effect: 'noise', param: 'amount' } }),
    ]),
    [],
  )
})

test('validation names the real problem and nothing else', () => {
  assert.deepEqual(validateModulations([mod()]), [])
  assert.deepEqual(validateModulations([mod(), mod({ id: 'm2' })]), ['two modulations on cell.size'])
  const unknownParam = mod({ target: { effect: 'dancing', param: 'nope' } })
  assert.ok(validateModulations([unknownParam]).some((p) => p.includes('unknown dancing parameter')))
  const unknownEffect = mod({ target: { effect: 'warp', param: 'amount' } as never })
  assert.ok(validateModulations([unknownEffect]).some((p) => p.includes('unknown effect')))
  const badRange = mod({ reactivity: { response: 0.2, range: [1, 9], force: 0.5, curve: 'linear' } })
  assert.ok(validateModulations([badRange]).some((p) => p.includes('outside')))
  assert.ok(validateModulations([mod({ reactivity: { response: 2, range: [1, 0.5], force: 0.5, curve: 'exp' } })])
    .some((p) => p.includes('response outside')))
})

test('the effect registry owns its parameters', () => {
  assert.deepEqual([...EFFECT_PARAMS.dancing], ['radius', 'grain', 'speed', 'response'])
  assert.deepEqual([...EFFECT_PARAMS.noise], ['seed', 'scale', 'warp'])
  for (const [path, [lo, hi]] of Object.entries(PROPERTY_SPAN)) assert.ok(lo < hi, `${path} span is inverted`)
})

test('composition is base + deltas, clamped, and the base is never written', () => {
  assert.equal(composeValue(0.6, [], 0.25, 1.6), 0.6)
  assert.equal(composeValue(0.6, [{ key: 'a', value: 0.2 }], 0.25, 1.6), 0.8)
  assert.equal(composeValue(0.6, [{ key: 'a', value: 0.2 }, { key: 'b', value: 0.1 }], 0.25, 1.6), 0.9)
  assert.equal(composeValue(0.6, [{ key: 'a', value: 2 }], 0.25, 1.6), 1.6)
  assert.equal(composeValue(0.6, [{ key: 'a', value: -2 }], 0.25, 1.6), 0.25)
})

test('composition does not depend on the order the deltas arrive in', () => {
  const deltas = [
    { key: 'cell.size', value: 0.123 },
    { key: 'effect:dancing.amount', value: 0.0042 },
    { key: 'cell.padding', value: -0.0007 },
  ]
  const forward = composeValue(0.3, deltas, 0, 1)
  const backward = composeValue(0.3, [...deltas].reverse(), 0, 1)
  const shuffled = composeValue(0.3, [deltas[1], deltas[2], deltas[0]], 0, 1)
  assert.equal(forward, backward)
  assert.equal(forward, shuffled)
})

test('the derived modulation maps the panel fields and defaults to cell.size', () => {
  const m = modulationFromConfig('m0', 'pulse', { response: 0.2, range: [1, 0.55], force: 0.75, curve: 'exp' })
  assert.equal(m.id, 'm0')
  assert.equal(m.source, 'pulse')
  assert.equal(m.target, 'cell.size')
  assert.equal(m.enabled, true)
  assert.deepEqual(m.reactivity.range, [1, 0.55])
  const pad = modulationFromConfig('m1', 'bass', m.reactivity, 'cell.padding')
  assert.equal(pad.target, 'cell.padding')
  assert.deepEqual(validateModulations([m, pad]), [])
})

test('the Dancing effect owns four modulatable parameters and keeps scope manual', () => {
  assert.deepEqual([...EFFECT_PARAMS.dancing], ['radius', 'grain', 'speed', 'response'])
  const d = dancingOf()
  assert.deepEqual(d, DANCING_DEFAULTS)
  // defaults must reproduce the old globals, or swapping the owner would move every frame
  assert.equal(d.radius, 1.5)
  assert.equal(d.grain, 0.4)
  assert.equal(d.speed, 0.45)
  assert.equal(d.response, 0.2)
  assert.equal(d.scope, 'both')
})

test('Dancing clamps every field and rejects an unknown scope', () => {
  assert.equal(dancingOf({ radius: 99 }).radius, 3)
  assert.equal(dancingOf({ radius: -1 }).radius, 0.5)
  assert.equal(dancingOf({ speed: 9 }).speed, 1.6)
  assert.equal(dancingOf({ grain: 2 }).grain, 1)
  assert.equal(dancingOf({ response: -1 }).response, 0)
  assert.equal(dancingOf({ scope: 'nope' as never }).scope, 'both')
  assert.equal(dancingOf({ scope: 'cells' }).scope, 'cells')
  assert.equal(dancingOf({ radius: Number.NaN }).radius, 1.5)
})

test('Dancing modulation uses real parameter spans and playable ceilings', () => {
  assert.deepEqual(EFFECT_SPAN.dancing.radius, [0.5, 3])
  assert.deepEqual(EFFECT_SPAN.dancing.speed, [0.3, 1.6])
  assert.equal(deltaForEffect({ effect: 'dancing', param: 'radius' }, 1, 1, 1.5), 1.5)
  assert.equal(deltaForEffect({ effect: 'dancing', param: 'grain' }, 0.5, 0.5, 0.4), 0.1)
  assert.equal(deltaForEffect({ effect: 'dancing', param: 'speed' }, Number.NaN, 1, 1), 0)
  assert.equal(defaultCeiling({ effect: 'dancing', param: 'radius' }), 0.5)
  assert.equal(defaultCeiling({ effect: 'dancing', param: 'grain' }), 0.3)
})

test('Dancing composition clamps numeric fields and preserves enabled and scope', () => {
  const base = dancingOf({ enabled: true, radius: 2.8, grain: 0.8, speed: 1.5, response: 0.7, scope: 'cells' })
  const out = modulateDancing(base, { radius: 1, grain: 0.5, speed: 0.2, response: -1 })
  assert.deepEqual(out, { enabled: true, radius: 3, grain: 1, speed: 1.6, response: 0, scope: 'cells' })
})

test('validation checks Dancing ranges against the effect parameter span', () => {
  const radius = mod({ target: { effect: 'dancing', param: 'radius' }, reactivity: { response: 0.2, range: [1, 0.5], force: 1, curve: 'linear' } })
  assert.deepEqual(validateModulations([radius]), [])
  const bad = mod({ target: { effect: 'dancing', param: 'radius' }, reactivity: { response: 0.2, range: [1, 4], force: 1, curve: 'linear' } })
  assert.ok(validateModulations([bad]).some((p) => p.includes('outside')))
})

test('shape properties expose real inspector spans, not cell fallbacks', () => {
  assert.deepEqual(PROPERTY_SPAN['shape.padding'], [-0.3, 0.3])
  assert.deepEqual(PROPERTY_SPAN['shape.cornerRadius'], [0, 0.5])
  assert.deepEqual(PROPERTY_SPAN['shape.innerRadius'], [0, 0.5])
  assert.deepEqual(PROPERTY_SPAN['shape.goopHeight'], [0, 1])
  assert.deepEqual(PROPERTY_SPAN['shape.goopProfile'], [0, 1])
  assert.deepEqual(PROPERTY_SPAN['shape.goopStrength'], [0, 1])
  assert.deepEqual(PROPERTY_SPAN['shape.joinAttack'], [0, 1])
  assert.deepEqual(PROPERTY_SPAN['shape.joinRelease'], [0, 1])
})

test('a delta stays inside the target span and ignores a non finite amount', () => {
  const [lo, hi] = PROPERTY_SPAN['cell.padding']
  assert.equal(deltaFor('cell.padding', 1, 1), hi - lo)
  assert.equal(deltaFor('cell.padding', 0, 1), 0)
  assert.equal(deltaFor('cell.padding', Number.NaN, 1), 0)
  assert.ok(deltaFor('cell.padding', 1, 0.61) < hi - lo)
})

test('the ink transform has its own paths: scale shrink, rotation degrees, opacity fade', () => {
  // the three paths the shader pass reads, each with a span that maps a 0..1 amount to a real delta
  assert.equal(deltaFor('cell.scale', 1, 1), 1, 'full amount shrinks by one whole unit')
  assert.equal(deltaFor('cell.rotation', 1, 1), 180, 'a full turn is 180 degrees, the parameter max')
  assert.equal(deltaFor('cell.opacity', 1, 1), 1)
  assert.equal(deltaFor('cell.opacity', 0.5, 0.5), 0.25, 'amount x force')
  // the corner radius is already at its ceiling at the default 0.5, so the modulation is a reduction
  assert.equal(deltaFor('cell.cornerRadius', 1, 1), 0.5)
  // the runtime span wins over the static one: an offset ceiling is in cells, not a percentage
  assert.equal(deltaFor('cell.offsetX', 1, 1, [0, 12]), 12)
  assert.equal(deltaFor('cell.offsetX', 0.5, 0.5, [0, 12]), 3)
})

test('a movement step takes the sign of its direction, and the range the matching edge', () => {
  // right/down are the defaults; left/up move backwards and measure to the opposite edge
  assert.equal(moveSign('x'), 1)
  assert.equal(moveSign('x', 'right'), 1)
  assert.equal(moveSign('x', 'left'), -1)
  assert.equal(moveSign('y'), 1)
  assert.equal(moveSign('y', 'down'), 1)
  assert.equal(moveSign('y', 'up'), -1)
  // a direction of the other axis does not flip the sign
  assert.equal(moveSign('x', 'up'), 1)
  assert.equal(moveSign('y', 'left'), 1)
})

test('canonical cell properties have playable ceilings in their own units', () => {
  assert.equal(defaultCeiling('cell.roundness'), 0.5)
  assert.equal(defaultCeiling('cell.aspect'), 0.5)
  assert.equal(defaultCeiling('cell.orthoAttraction'), 0.5)
  assert.deepEqual(spanFor('cell.roundness', 0.2), [0, 0.2])
  assert.deepEqual(spanFor('cell.aspect', 0.4), [0, 0.4])
  assert.deepEqual(spanFor('cell.diagAttraction', 99), [0, 1])
})

test('the ceiling is the panel value and never goes past the parameter max', () => {
  assert.deepEqual(spanFor('cell.offsetX', undefined, 12), [0, 12], 'empty = the grid range')
  assert.deepEqual(spanFor('cell.offsetX', 5, 12), [0, 5], 'the knob value is the ceiling')
  assert.deepEqual(spanFor('cell.offsetY', 99, 12), [0, 12], 'never above the grid range')
  assert.deepEqual(spanFor('cell.rotation', undefined), [0, 180])
  assert.deepEqual(spanFor('cell.rotation', 400), [0, 180])
  assert.deepEqual(spanFor('cell.cornerRadius', 0.2), [0, 0.2])
  assert.deepEqual(spanFor('cell.innerRadius', 0.2), [0, 0.2])
  assert.deepEqual(spanFor('cell.scale', 0.4), [0, 0.4])
  assert.deepEqual(spanFor('cell.padding', 0.5, 12), [0, 0.5], 'padding obeys its panel ceiling')
  assert.equal(spanFor('grid.lineWidth', 1, 12), undefined)
  // the delta follows the ceiling: half the ceiling is half the travel
  assert.equal(deltaFor('cell.rotation', 1, 1, spanFor('cell.rotation', 60)), 60)
})
