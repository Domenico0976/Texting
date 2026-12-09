// span-range.test.ts — T153: one span per path, assignments inside it, depth derived from it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PROPERTY_SPAN, validateModulations, type PropertyPath } from './modulation.ts'
import { CONTROLLED_PATHS } from './modulation-catalog.ts'
import { depthSpanFor } from './preset-row.ts'
import { makeReactivityRow } from './reactivity-assign.ts'

const within = (value: number, [lo, hi]: [number, number]) => value >= lo - 1e-9 && value <= hi + 1e-9

const inside = (value: number, [lo, hi]: [number, number]) => value >= lo - 1e-9 && value <= hi + 1e-9

test('aliases share the canonical span', () => {
  assert.deepEqual(PROPERTY_SPAN['cell.scale'], PROPERTY_SPAN['cell.size'])
  assert.deepEqual(PROPERTY_SPAN['cell.cornerRadius'], PROPERTY_SPAN['cell.roundness'])
})

test('depth spans derive from the absolute span', () => {
  assert.deepEqual(depthSpanFor('cell.rotation'), [-180, 180])
  assert.deepEqual(depthSpanFor('cell.opacity'), [-1, 1])
  assert.deepEqual(depthSpanFor('cell.padding'), [-0.3, 0.3])
  assert.deepEqual(depthSpanFor('cell.size'), [-1.5, 1.5])
  assert.deepEqual(depthSpanFor('element.scale'), [-3, 3])
  assert.deepEqual(depthSpanFor('element.offsetX'), [-12, 12], 'movement stays grid-bound')
})

test('every knob assignment used by the inspector stays in span and validates', () => {
  const samples: Array<[PropertyPath, number, number]> = [
    ['element.offsetX', 0, 6], ['element.offsetY', 0, 6],
    ['element.rotation', 0, 360], ['element.scale', 1, 1], ['element.opacity', 1, 1],
    ['shape.goop', 0.35, 1], ['shape.padding', 0.12, 0.3],
    ['shape.cornerRadius', 0.5, 0.5], ['shape.innerRadius', 0.25, 0.5],
    ['shape.goopProfile', 0.65, 1],
    ['cell.size', 0.6, 1.5], ['cell.scale', 0.6, 1.5], ['cell.roundness', 1, 1],
    ['cell.cornerRadius', 1, 1], ['cell.aspect', 0, 1], ['cell.padding', 0.12, 0.3],
    ['cell.innerRadius', 0.5, 0.5], ['cell.rotation', 0, 180], ['cell.opacity', 1, 1],
    ['cell.goopForce', 1, 1],
    ['cell.offsetX', 0, 1], ['cell.offsetY', 0, 1],
  ]
  assert.equal(samples.length, CONTROLLED_PATHS.length, 'one sample per controlled path')
  for (const [path, base, max] of samples) {
    const span = PROPERTY_SPAN[path]
    const row = makeReactivityRow({ target: path, base, max, scope: path.startsWith('cell.') ? 'cells' : 'shape', label: path })
    const range = row.modulations[0].reactivity.range
    assert.ok(within(range[0], span), `${path}: range ${range[0]} outside ${span}`)
    assert.ok(within(range[1], span), `${path}: range ${range[1]} outside ${span}`)
    assert.ok(inside(row.depth, depthSpanFor(path)), `${path}: depth ${row.depth} outside its span`)
    assert.deepEqual(validateModulations(row.modulations), [], `${path}: validator rejected the assignment`)
  }
})

test('the validator still catches a range outside the span', () => {
  const row = makeReactivityRow({ target: 'element.offsetX', base: 0, max: 6, scope: 'shape', label: 'x' })
  row.modulations[0].reactivity.range = [0, 99]
  assert.ok(validateModulations(row.modulations).some((problem) => problem.includes('outside')))
})
