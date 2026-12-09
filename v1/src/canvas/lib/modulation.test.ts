import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_CEILING, PROPERTY_PATHS, PROPERTY_SPAN, composeValue, defaultCeiling, deltaFor,
  duplicateTargets, modulationFromConfig, targetKey, validateModulations,
  type Modulation, type ReactivityShape,
} from './modulation.ts'

const shape = (over: Partial<ReactivityShape> = {}): ReactivityShape => ({
  response: 0.2, range: [0.25, 1], force: 0.5, curve: 'linear', ...over,
})

const mod = (over: Partial<Modulation> = {}): Modulation => ({
  id: 'm1', target: 'cell.size', source: 'db', enabled: true, reactivity: shape(), ...over,
})

test('every property path has one finite span with lo <= hi', () => {
  assert.equal(PROPERTY_PATHS.length, 26)
  assert.equal(new Set(PROPERTY_PATHS).size, 26)
  for (const path of PROPERTY_PATHS) {
    const [lo, hi] = PROPERTY_SPAN[path]
    assert.ok(Number.isFinite(lo) && Number.isFinite(hi), `${path} span is not finite`)
    assert.ok(lo <= hi, `${path} span is inverted`)
  }
})

test('deltaFor scales the span and clamps amount and force', () => {
  assert.equal(deltaFor('cell.rotation', 1, 1), 180)
  assert.equal(deltaFor('cell.rotation', 0.5, 1), 90)
  assert.equal(deltaFor('cell.rotation', 1, 0.5), 90)
  assert.equal(deltaFor('cell.rotation', 2, 1), 180, 'amount above 1 is clamped')
  assert.equal(deltaFor('cell.rotation', -1, 1), 0, 'negative amount is clamped to 0')
  assert.equal(deltaFor('cell.rotation', Number.NaN, 1), 0)
  assert.equal(deltaFor('cell.rotation', 1, Number.NaN), 0)
  assert.equal(deltaFor('cell.size', 1, 1), PROPERTY_SPAN['cell.size'][1] - PROPERTY_SPAN['cell.size'][0])
})

test('composeValue sums, clamps and does not depend on the delta order', () => {
  assert.equal(composeValue(5, [{ key: 'a', value: 1 }, { key: 'b', value: 2 }], 0, 10), 8)
  assert.equal(composeValue(9, [{ key: 'a', value: 5 }], 0, 10), 10)
  assert.equal(composeValue(1, [{ key: 'a', value: -5 }], 0, 10), 0)
  const first = composeValue(0.1, [{ key: 'b', value: 0.7 }, { key: 'a', value: 0.2 }], 0, 1)
  const second = composeValue(0.1, [{ key: 'a', value: 0.2 }, { key: 'b', value: 0.7 }], 0, 1)
  assert.equal(first, second)
  assert.equal(composeValue(Number.NaN, [{ key: 'a', value: 2 }], 0, 10), 2)
  assert.equal(composeValue(1, [{ key: 'a', value: Number.NaN }], 0, 10), 1)
})

test('targetKey names a property plainly and an effect with its prefix', () => {
  assert.equal(targetKey('cell.size'), 'cell.size')
  assert.equal(targetKey({ effect: 'dancing', param: 'radius' }), 'effect:dancing.radius')
})

test('duplicateTargets reports each repeated path once, disabled rows included', () => {
  const mods = [
    mod({ id: 'a', target: 'cell.size' }),
    mod({ id: 'b', target: 'cell.size', enabled: false }),
    mod({ id: 'c', target: { effect: 'dancing', param: 'radius' } }),
  ]
  assert.deepEqual(duplicateTargets(mods), ['cell.size'])
  assert.deepEqual(duplicateTargets([...mods, mod({ id: 'd', target: { effect: 'dancing', param: 'radius' } })]), ['cell.size', 'effect:dancing.radius'])
})

test('validateModulations names the real problem and nothing else', () => {
  assert.deepEqual(validateModulations([mod({ reactivity: shape({ range: [0.25, 1] }) })]), [])
  assert.deepEqual(validateModulations([mod({ id: '' })]), ['a modulation needs an id'])
  assert.deepEqual(validateModulations([mod({ target: 'nope.nope' as never })]), ['unknown property: nope.nope'])
  assert.deepEqual(validateModulations([mod(), mod({ id: 'm2' })]), ['two modulations on cell.size'])
  assert.deepEqual(
    validateModulations([mod({ reactivity: shape({ range: [2, 3] }) })]),
    ['cell.size: range 2..3 outside 0..1.5'],
  )
  assert.deepEqual(validateModulations([mod({ reactivity: shape({ force: 2, response: -1 }) })]), [
    'cell.size: force outside 0..1',
    'cell.size: response outside 0..1',
  ])
})

test('defaultCeiling ships a playable value for the common targets', () => {
  assert.equal(defaultCeiling('cell.size'), 0.45)
  assert.equal(defaultCeiling({ effect: 'dancing', param: 'radius' }), 0.5)
  assert.equal(defaultCeiling('shape.padding'), undefined)
  assert.equal(DEFAULT_CEILING['cell.rotation'], 180)
})

test('modulationFromConfig defaults the target to cell.size and keeps the ceiling optional', () => {
  const bare = modulationFromConfig('x', 'dB', shape())
  assert.equal(bare.target, 'cell.size')
  assert.equal(bare.enabled, true)
  assert.ok(!('ceiling' in bare), 'no ceiling key when it is not given')
  const withCeiling = modulationFromConfig('y', 'Bass', shape(), 'cell.rotation', 90)
  assert.equal(withCeiling.target, 'cell.rotation')
  assert.equal(withCeiling.ceiling, 90)
})
