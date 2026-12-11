// reactivity-assign.test.ts — T143: assignment from the knob.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  REACTIVITY_TAKEN, bindingRow, canAssignBinding, freeCellsFor, makeReactivityRow, removeBinding,
} from './reactivity-assign.ts'
import { makePresetRow } from './preset-row.ts'
import { modulationFromConfig } from './modulation.ts'

const row = (id: string, target: any, scope: 'shape' | 'cells', depth = 0, cells: { x: number; y: number }[] = []) => makePresetRow(
  id,
  { scene: 'Scene 1', element: scope === 'shape' ? 'Whole Shape' : 'Grid', param: 'x' },
  'db',
  { scope, depth, cells, modulations: [modulationFromConfig(`m-${id}`, 'db', { band: [20, 20000], response: 0.2, range: [0, 1], force: 0.75, curve: 'linear' }, target)] },
)

test('assign creates range [base, max], source db and the sweep as depth', () => {
  const created = makeReactivityRow({ target: 'shape.goopProfile', base: 0.65, max: 1, scope: 'shape', label: 'Goop profile' })
  assert.equal(created.presetId, 'db')
  assert.equal(created.scope, 'shape')
  assert.equal(created.depth, 0.35)
  const modulation = created.modulations[0]
  assert.equal(modulation.source, 'db')
  assert.deepEqual(modulation.reactivity.range, [0.65, 1])
  assert.equal(modulation.reactivity.curve, 'linear')
  assert.equal(modulation.reactivity.response, 0.2)
  assert.equal(modulation.target, 'shape.goopProfile')
})

test('a cells assignment keeps the selected cells', () => {
  const created = makeReactivityRow({
    target: 'cell.size', base: 0.5, max: 1.5, scope: 'cells',
    cells: [{ x: 2, y: 2 }], label: 'Size',
  })
  assert.deepEqual(created.cells, [{ x: 2, y: 2 }])
  assert.equal(created.modulations[0].reactivity.range[1], 1.5)
})

test('T152: a knob already at its span ceiling sweeps down instead of a zero range', () => {
  const created = makeReactivityRow({ target: 'element.scale', base: 1, max: 1, scope: 'shape', label: 'Element scale' })
  assert.deepEqual(created.modulations[0].reactivity.range, [1, 0], 'the sweep reaches 0: the whole shape collapses to a point')
  assert.equal(created.depth, -1)
})

test('assignment is refused on a path that already has a binding in the same layer', () => {
  const rows = [row('a', 'shape.goopProfile', 'shape')]
  assert.equal(canAssignBinding(rows, 'shape.goopProfile', 'shape'), false)
  assert.ok(bindingRow(rows, 'shape.goopProfile', 'shape'))
  // The other layer is a different binding.
  assert.equal(canAssignBinding(rows, 'shape.goopProfile', 'cells', [{ x: 2, y: 2 }]), true)
  assert.equal(REACTIVITY_TAKEN, 'Reactivity already assigned')
})

test('T191: the same parameter is assignable on cells no binding owns', () => {
  const rows = [row('a', 'cell.rotation', 'cells', 2, [{ x: 2, y: 2 }])]
  assert.equal(canAssignBinding(rows, 'cell.rotation', 'cells', [{ x: 2, y: 2 }]), false, 'same cell: refused')
  assert.equal(canAssignBinding(rows, 'cell.rotation', 'cells', [{ x: 3, y: 2 }]), true, 'other cell: allowed')
  assert.deepEqual(freeCellsFor(rows, 'cell.rotation', [{ x: 2, y: 2 }, { x: 3, y: 2 }]), [{ x: 3, y: 2 }])
  assert.deepEqual(bindingRow(rows, 'cell.rotation', 'cells', [{ x: 3, y: 2 }]), null)
  assert.equal(bindingRow(rows, 'cell.rotation', 'cells', [{ x: 2, y: 2 }])?.id, 'a')
})

test('T191: removing with cells drops only the overlapping binding', () => {
  const rows = [
    row('a', 'cell.rotation', 'cells', 2, [{ x: 0, y: 0 }]),
    row('b', 'cell.rotation', 'cells', 2, [{ x: 3, y: 3 }]),
    row('c', 'cell.size', 'cells', 1, [{ x: 0, y: 0 }]),
  ]
  assert.deepEqual(removeBinding(rows, 'cell.rotation', 'cells', [{ x: 0, y: 0 }]).map((r) => r.id), ['b', 'c'])
  // Without cells it drops every binding of that path in the layer (shape behaviour).
  assert.deepEqual(removeBinding(rows, 'cell.rotation', 'cells').map((r) => r.id), ['c'])
})

test('T193: cell.scale and cell.size are the same parameter', () => {
  const rows = [row('a', 'cell.scale', 'cells', 2, [{ x: 2, y: 2 }])]
  assert.equal(canAssignBinding(rows, 'cell.size', 'cells', [{ x: 2, y: 2 }]), false)
  assert.equal(bindingRow(rows, 'cell.size', 'cells', [{ x: 2, y: 2 }])?.id, 'a')
  assert.equal(bindingRow(rows, 'cell.scale', 'cells', [{ x: 2, y: 2 }])?.id, 'a')
  assert.deepEqual(removeBinding(rows, 'cell.size', 'cells', [{ x: 2, y: 2 }]), [])
})

test('an uncontrolled path cannot be assigned', () => {
  assert.equal(canAssignBinding([], 'grid.lineWidth', 'shape'), false)
})

test('remove drops only that binding and keeps the other paths', () => {
  const rows = [
    row('a', 'shape.goopProfile', 'shape'),
    row('b', 'shape.goop', 'shape'),
    row('c', 'shape.goopProfile', 'cells'),
  ]
  const next = removeBinding(rows, 'shape.goopProfile', 'shape')
  assert.deepEqual(next.map((r) => r.id), ['b', 'c'])
})
