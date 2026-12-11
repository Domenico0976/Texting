// cell-reactivity.test.ts — T192: the user's scenarios, as executable rules.
// 1 both cells unmodulated · 2 one modulated + one free · 3 two groups on one parameter
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyReactivityAction, reactivityActions, selectionOwnership,
} from './cell-reactivity.ts'
import { makePresetRow } from './preset-row.ts'
import { modulationFromConfig, type PropertyPath } from './modulation.ts'

const row = (id: string, target: PropertyPath, cells: { x: number; y: number }[]) => makePresetRow(
  id,
  { scene: 'Scene 1', element: 'Grid', cell: id, param: 'x' },
  'db',
  {
    scope: 'cells',
    cells,
    modulations: [modulationFromConfig(`m-${id}`, 'db', { band: [20, 20000], response: 0.2, range: [0, 1], force: 0.75, curve: 'linear' }, target)],
  },
)

const A = { x: 0, y: 0 }
const B = { x: 2, y: 2 }
const C = { x: 4, y: 1 }
const T = 'cell.rotation'

test('scenario 1: two free cells -> one assignment covers both', () => {
  const ownership = selectionOwnership([], T, [A, B])
  assert.deepEqual(reactivityActions(ownership), ['assign'])
  assert.deepEqual(ownership.free, [A, B])
  const out = applyReactivityAction([], ownership, 'assign')
  assert.deepEqual(out.newCells, [A, B])
  assert.equal(out.rows.length, 0, 'the caller creates the binding')
})

test('scenario 2: one modulated cell + one free -> add, ignore or delete', () => {
  const rows = [row('r1', T, [A])]
  const ownership = selectionOwnership(rows, T, [A, B])
  assert.deepEqual(ownership.groups.map((g) => g.rowId), ['r1'])
  assert.deepEqual(ownership.free, [B])
  assert.deepEqual(reactivityActions(ownership), ['add', 'ignore', 'delete'])

  const added = applyReactivityAction(rows, ownership, 'add')
  assert.deepEqual(added.rows.find((r) => r.id === 'r1')?.cells, [A, B], 'the free cell joins the group')

  const ignored = applyReactivityAction(rows, ownership, 'ignore')
  assert.deepEqual(ignored.newCells, [B], 'the new group only takes the cells without a modulation')
  assert.equal(ignored.sourceRowId, 'r1', 'and copies the existing group settings')
  assert.deepEqual(ignored.rows.find((r) => r.id === 'r1')?.cells, [A], 'the old group is untouched')

  const deleted = applyReactivityAction(rows, ownership, 'delete')
  assert.deepEqual(deleted.rows, [], 'the group only had the selected cell: the whole binding goes')
})

test('scenario 2c: delete takes only the selected cells out of a larger group', () => {
  const rows = [row('r1', T, [A, B])]
  const ownership = selectionOwnership(rows, T, [A])
  assert.deepEqual(reactivityActions(ownership), ['delete'])
  const deleted = applyReactivityAction(rows, ownership, 'delete')
  assert.deepEqual(deleted.rows.find((r) => r.id === 'r1')?.cells, [B], 'the preset survives with its other cell')
})

test('scenario 2b: deleting the only cell of a group removes the row', () => {
  const rows = [row('r1', T, [A])]
  const ownership = selectionOwnership(rows, T, [A])
  assert.deepEqual(reactivityActions(ownership), ['delete'])
  assert.deepEqual(applyReactivityAction(rows, ownership, 'delete').rows, [])
})

test('scenario 3: two groups on one parameter -> merge into the first', () => {
  const rows = [row('r1', T, [A]), row('r2', T, [B])]
  const ownership = selectionOwnership(rows, T, [A, B])
  assert.deepEqual(ownership.groups.map((g) => g.rowId), ['r1', 'r2'])
  assert.deepEqual(ownership.free, [])
  assert.deepEqual(reactivityActions(ownership), ['merge', 'delete'])

  const merged = applyReactivityAction(rows, ownership, 'merge')
  assert.equal(merged.rows.length, 1)
  assert.equal(merged.rows[0].id, 'r1', 'the first row wins')
  assert.deepEqual(merged.rows[0].cells, [A, B])
})

test('scenario 3b: ignore forks the cells without a modulation, never duplicating a target', () => {
  const rows = [row('r1', T, [A]), row('r2', T, [B])]
  const ownership = selectionOwnership(rows, T, [A, B, C])
  assert.deepEqual(ownership.free, [C])
  const out = applyReactivityAction(rows, ownership, 'ignore')
  assert.deepEqual(out.newCells, [C], 'only the unowned cell enters the new group')
  assert.equal(out.sourceRowId, 'r1')
  // the new group shares no cell with an existing one: no duplicate target on any cell
  for (const group of ownership.groups) {
    assert.equal(out.newCells.some((c) => group.cells.some((g) => g.x === c.x && g.y === c.y)), false)
  }
})

test('a parameter bound on other cells does not own this selection', () => {
  const rows = [row('r1', T, [C])]
  const ownership = selectionOwnership(rows, T, [A, B])
  assert.deepEqual(ownership.groups, [])
  assert.deepEqual(reactivityActions(ownership), ['assign'])
})

test('rows on another parameter or on the shape never own the cell', () => {
  const rows = [
    row('r1', 'cell.size', [A]),
    makePresetRow('r2', { scene: 'S', element: 'Whole Shape', param: 'Rotation' }, 'db', {
      scope: 'shape',
      modulations: [modulationFromConfig('m-r2', 'db', { band: [20, 20000], response: 0.2, range: [0, 1], force: 0.75, curve: 'linear' }, T)],
    }),
  ]
  assert.deepEqual(selectionOwnership(rows, T, [A]).groups, [])
  assert.deepEqual(selectionOwnership(rows, 'cell.size', [A]).groups.map((g) => g.rowId), ['r1'])
})
