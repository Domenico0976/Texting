// cell-inspector.test.ts — T149: the Cells rows are the per-cell controls the picker offers.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CELL_PROPERTY_GROUPS, applyCellPatch, cellInspectorRows, cellMotionRows, resetCellGroup,
} from './cell-inspector.ts'
import {
  CELL_PROPERTY_NAMES, cellGlobalsFromControls, defaultCellGlobals, resolveCellFrames,
} from './cell-field.ts'

test('every cell property lives in exactly one inspector group', () => {
  const grouped = Object.values(CELL_PROPERTY_GROUPS).flat()
  assert.deepEqual([...grouped].sort(), [...CELL_PROPERTY_NAMES].sort())
  assert.equal(new Set(grouped).size, grouped.length, 'a property cannot be in two groups')
})

test('rows read the override and mark base, mixed and overridden', () => {
  const globals = { ...defaultCellGlobals(), padding: 0.1 }
  const overrides = new Map([
    [7, { size: 0.5 }],
    [9, { size: 0.8 }],
  ])
  const rows = cellInspectorRows([7, 9], globals, overrides)
  const size = rows.find((row) => row.property === 'size')
  assert.ok(size)
  assert.equal(size.value, 0.5)
  assert.equal(size.base, globals.size)
  assert.ok(size.mixed, 'two different sizes are mixed')
  assert.ok(size.overridden, 'the override flag is set')
  const aspect = rows.find((row) => row.property === 'aspect')
  assert.ok(aspect)
  assert.equal(aspect.mixed, false)
  assert.equal(aspect.overridden, false)
  const padding = rows.find((row) => row.property === 'padding')
  assert.ok(padding)
  assert.equal(padding.base, 0.1, 'the base comes from the globals')
})

test('no selection has no rows', () => {
  assert.deepEqual(cellInspectorRows([], defaultCellGlobals(), new Map()), [])
})

test('the panel controls map to the globals the canvas resolves', () => {
  const globals = cellGlobalsFromControls({
    size: 0.6, rotation: 30, opacity: 0.5, cornerRadius: 0.8,
    padding: 0.12, innerRadius: 1, goop: 0.35,
  })
  assert.equal(globals.size, 0.6)
  assert.equal(globals.rotation, 30)
  assert.equal(globals.opacity, 0.5)
  assert.equal(globals.roundness, 0.8)
  assert.equal(globals.padding, 0.12)
  assert.equal(globals.innerRadius, 0.5)
  assert.equal(globals.goopDiameter, 0.35)
})

test('a patch writes every selected id and keeps the other properties', () => {
  const store = new Map([[3, { size: 0.4, rotation: 15 }]])
  const next = applyCellPatch(store, [3, 5], { aspect: 0.25 })
  assert.equal(next.get(3)?.aspect, 0.25)
  assert.equal(next.get(3)?.rotation, 15, 'unrelated properties survive')
  assert.equal(next.get(5)?.aspect, 0.25)
})

test('reset clears one group and leaves the other groups intact', () => {
  const store = new Map([[2, { size: 0.4, padding: 0.2, goopForce: 0.3 }]])
  const next = resetCellGroup(store, [2], 'geometry')
  assert.equal(next.get(2)?.size, undefined)
  assert.equal(next.get(2)?.padding, undefined)
  assert.equal(next.get(2)?.goopForce, 0.3, 'junction is not in the geometry group')
})

test('T152: motion rows read the per-cell base offset and mark mixed/override', () => {
  const rows = cellMotionRows([7, 9], new Map([
    [7, { offsetX: 0.25 }],
    [9, { offsetX: 0.5 }],
  ]))
  const x = rows.find((row) => row.property === 'offsetX')
  assert.ok(x)
  assert.equal(x.value, 0.25)
  assert.ok(x.mixed)
  assert.ok(x.overridden)
  const y = rows.find((row) => row.property === 'offsetY')
  assert.ok(y)
  assert.equal(y.value, 0)
  assert.equal(y.overridden, false)
})

test('T152: resetting kinetic clears rotation, opacity and the movement base', () => {
  const store = new Map([[2, { rotation: 10, opacity: 0.5, offsetX: 0.4, offsetMaskX: 1 }]])
  const next = resetCellGroup(store, [2], 'kinetic')
  assert.equal(next.get(2), undefined, 'nothing is left on the cell')
})

test('T152: the audio movement delta adds on top of the base offset', () => {
  const [cell] = resolveCellFrames({
    globals: defaultCellGlobals(),
    overrides: new Map([[1, { offsetX: 0.3, offsetMaskX: 1 }]]),
    audio: new Map([[1, { offsetX: 0.2, offsetMaskX: 1 }]]),
    cells: [{ id: 1, x: 0, y: 0, fill: 1 }],
  })
  assert.equal(cell.offsetX, 0.5)
  assert.equal(cell.offsetMaskX, 1)
})

test('T152: an appearance-only override does not claim the movement mask', () => {
  const [cell] = resolveCellFrames({
    globals: defaultCellGlobals(),
    overrides: new Map([[1, { size: 0.5 }]]),
    audio: new Map(),
    cells: [{ id: 1, x: 0, y: 0, fill: 1 }],
  })
  assert.equal(cell.offsetMaskX, 0)
})
