import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyCellPatch,
  cellBaseRows,
  CELL_PROPERTY_GROUPS,
  canonicalCellProperty,
  cellInspectorRows,
  resetCellGroup,
  resetCellProperties,
  SHAPE_CONTROL_OF_TARGET,
} from './cell-inspector.ts'
import { CELL_PROPERTY_NAMES, defaultCellGlobals, type CellOverride } from './cell-field.ts'

test('legacy React-to aliases resolve to the same canonical inspector property', () => {
  assert.equal(canonicalCellProperty('cell.size'), 'size')
  assert.equal(canonicalCellProperty('cell.scale'), 'size')
  assert.equal(canonicalCellProperty('cell.cornerRadius'), 'roundness')
  assert.equal(canonicalCellProperty('cell.rotation'), 'rotation')
  assert.equal(canonicalCellProperty('cell.offsetX'), null)
  assert.equal(canonicalCellProperty('cell.goopDiameter'), 'goopDiameter')
  assert.equal(canonicalCellProperty('cell.attractionRange'), 'goopDiameter')
  assert.equal(canonicalCellProperty('cell.orthoAttraction'), 'goopForce')
  assert.equal(canonicalCellProperty('cell.diagAttraction'), 'goopForce')
})

test('inspector rows expose effective values, mixed state and override ownership', () => {
  const globals = defaultCellGlobals()
  const overrides = new Map([[1, { size: 1.2 }], [2, { opacity: 0.5 }]])
  const rows = cellInspectorRows([1, 2], globals, overrides)
  assert.equal(rows.length, 11)
  const size = rows.find((row) => row.property === 'size')!
  assert.equal(size.value, 1.2)
  assert.equal(size.mixed, true)
  assert.equal(size.overridden, true)
  const opacity = rows.find((row) => row.property === 'opacity')!
  assert.equal(opacity.value, 1)
  assert.equal(opacity.mixed, true)
  assert.equal(opacity.overridden, true)
  assert.deepEqual(cellInspectorRows([], globals, overrides), [])
})

test('base rows expose the Shape base read-only: value equals base, nothing overridden', () => {
  const globals = defaultCellGlobals()
  globals.size = 1.2
  const rows = cellBaseRows(globals)
  assert.equal(rows.length, 11)
  for (const row of rows) {
    assert.equal(row.value, row.base)
    assert.equal(row.mixed, false)
    assert.equal(row.overridden, false)
  }
  assert.equal(rows.find((row) => row.property === 'size')!.value, 1.2)
})

test('inspector rows carry the Shape base next to the effective value', () => {
  const globals = defaultCellGlobals()
  const overrides = new Map([[1, { size: 1.2 }]])
  const rows = cellInspectorRows([1], globals, overrides)
  const size = rows.find((row) => row.property === 'size')!
  assert.equal(size.value, 1.2)
  assert.equal(size.base, globals.size)
  assert.equal(size.overridden, true)
  const roundness = rows.find((row) => row.property === 'roundness')!
  assert.equal(roundness.value, roundness.base)
  assert.equal(roundness.overridden, false)
})

test('editing the inspector patches only selected identities and keeps the store immutable', () => {
  const store = new Map<number, CellOverride>([[1, { size: 1.2 }], [2, { opacity: 0.5 }], [3, { aspect: 0.4 }]])
  const next = applyCellPatch(store, [1, 2], { rotation: 45 })
  assert.equal(next.get(1)?.rotation, 45)
  assert.equal(next.get(2)?.rotation, 45)
  assert.equal(next.get(3)?.rotation, undefined)
  assert.equal(store.get(1)?.rotation, undefined)

  const reset = applyCellPatch(next, [1, 2], { rotation: undefined })
  assert.equal(reset.get(1)?.rotation, undefined)
  assert.equal(reset.get(2)?.rotation, undefined)
  assert.equal(reset.get(1)?.size, 1.2)
})

test('the three reset groups partition every cell property exactly once', () => {
  const grouped = Object.values(CELL_PROPERTY_GROUPS).flat()
  assert.deepEqual([...grouped].sort(), [...CELL_PROPERTY_NAMES].sort())
  assert.equal(new Set(grouped).size, grouped.length)
})

test('geometry reset removes only geometry from the selected cells', () => {
  const store = new Map<number, CellOverride>([
    [1, { size: 1.2, goopForce: 0.4, rotation: 30, opacity: 0.5 }],
    [2, { size: 0.8, bridgePinch: 0.2 }],
    [3, { aspect: 0.4 }],
  ])
  const next = resetCellGroup(store, [1, 2], 'geometry')
  assert.equal(next.get(1)?.size, undefined)
  assert.equal(next.get(1)?.aspect, undefined)
  assert.equal(next.get(1)?.goopForce, 0.4)
  assert.equal(next.get(1)?.rotation, 30)
  assert.equal(next.get(2)?.size, undefined)
  assert.equal(next.get(2)?.bridgePinch, 0.2)
  assert.equal(next.get(3)?.aspect, 0.4)
  assert.equal(store.get(1)?.size, 1.2, 'the source store is immutable')
})

test('junction reset removes only junction values and keeps the rest of the override', () => {
  const store = new Map<number, CellOverride>([
    [1, { size: 1.2, goopForce: 0.4, goopDiameter: 0.7, bridgePinch: 0.2, innerRadius: 0.3 }],
    [2, { goopForce: 0.9, opacity: 0.5 }],
  ])
  const next = resetCellGroup(store, [1, 2], 'junction')
  assert.equal(next.get(1)?.goopForce, undefined)
  assert.equal(next.get(1)?.goopDiameter, undefined)
  assert.equal(next.get(1)?.bridgePinch, undefined)
  assert.equal(next.get(1)?.innerRadius, undefined)
  assert.equal(next.get(1)?.size, 1.2)
  assert.equal(next.get(2)?.goopForce, undefined)
  assert.equal(next.get(2)?.opacity, 0.5)
})

test('kinetic reset removes rotation and opacity, and an emptied override disappears', () => {
  const store = new Map<number, CellOverride>([
    [1, { rotation: 30, opacity: 0.5, size: 1.2 }],
    [2, { rotation: 10 }],
  ])
  const next = resetCellGroup(store, [1, 2], 'kinetic')
  assert.equal(next.get(1)?.rotation, undefined)
  assert.equal(next.get(1)?.opacity, undefined)
  assert.equal(next.get(1)?.size, 1.2)
  assert.equal(next.get(2), undefined, 'an override with no properties left is removed')
})

test('reset with an empty selection or unknown ids returns an immutable copy', () => {
  const store = new Map<number, CellOverride>([[1, { size: 1.2 }]])
  const empty = resetCellGroup(store, [], 'geometry')
  assert.deepEqual([...empty], [...store])
  assert.notEqual(empty, store)
  const unknown = resetCellProperties(store, [99], ['size'])
  assert.deepEqual([...unknown], [...store])
  assert.notEqual(unknown, store)
})

test('shape target to control mapping covers every writable shape target', () => {
  assert.equal(SHAPE_CONTROL_OF_TARGET['shape.goop'], 'goop')
  assert.equal(SHAPE_CONTROL_OF_TARGET['shape.goopStrength'], 'goopStrength')
  assert.equal(SHAPE_CONTROL_OF_TARGET['shape.innerRadius'], 'innerRadius')
  assert.equal(SHAPE_CONTROL_OF_TARGET['shape.size'], undefined)
})
