// knob-first-audit.test.ts — T145/T159: the path contract, all rows at once.
import test from 'node:test'
import assert from 'node:assert/strict'
import { auditKnobFirst } from './knob-first-audit.ts'
import { PROPERTY_PATHS } from './modulation.ts'
import { CONTROLLED_PATHS, isControlled, targetsForScope } from './modulation-catalog.ts'
import { REACT_TREE } from '../../audio/reactTo.ts'

const rows = auditKnobFirst()

test('the audit covers every property path exactly once', () => {
  assert.equal(rows.length, 26)
  assert.deepEqual(rows.map((row) => row.path).sort(), [...PROPERTY_PATHS].sort())
})

test('every path moves its own layer and returns to base on pause', () => {
  for (const row of rows) {
    assert.ok(Math.abs(row.delta) > 1e-4, `${row.path} did not move: ${row.delta}`)
    assert.ok(Math.abs(row.returned) < 1e-3, `${row.path} did not return to base: ${row.returned}`)
    assert.ok(Math.abs(row.leak) < 1e-6, `${row.path} leaked into another layer: ${row.leak}`)
  }
})

test('exactly the controlled paths have a knob in this build', () => {
  assert.equal(CONTROLLED_PATHS.length, 22)
  for (const row of rows) assert.equal(row.knob, isControlled(row.path), row.path)
  assert.deepEqual(
    rows.filter((row) => !row.knob).map((row) => row.path).sort(),
    ['cell.diagAttraction', 'cell.offset', 'cell.orthoAttraction', 'grid.lineWidth'],
  )
})

test('the picker never offers an uncontrolled path', () => {
  const offered = REACT_TREE.flatMap((element) => element.branches.flatMap((branch) => branch.leaves))
    .filter((leaf) => leaf.wired)
  for (const leaf of offered) assert.ok(isControlled(leaf.target!), leaf.id)
  for (const scope of ['shape', 'cells'] as const) {
    for (const path of targetsForScope(scope)) assert.ok(isControlled(path), `${scope}: ${path}`)
  }
})

test('cell rows never write the element/properties layers and vice versa', () => {
  for (const row of rows) {
    if (row.path.startsWith('cell.')) assert.ok(Math.abs(row.leak) < 1e-6, `${row.path} leaked out of the cells layer`)
    else if (row.path.startsWith('element.')) assert.ok(Math.abs(row.leak) < 1e-6, `${row.path} leaked into cells/shape`)
  }
})
