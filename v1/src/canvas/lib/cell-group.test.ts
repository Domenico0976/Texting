import test from 'node:test'
import assert from 'node:assert/strict'
import { createGroup, formatCells, groupMeta, groupOwner, overlapsCells } from './cell-group.ts'

test('formatCells shows layer names when the registry has them', () => {
  const cells = [{ x: 1, y: 2 }, { x: 0, y: 0 }]
  assert.equal(formatCells(cells), '1·1, 2·3')
  assert.equal(formatCells(cells, { '0:0': 'Lead', '1:2': 'Tail' }), 'Lead, Tail')
})

test('a cell without a name falls back to its coordinate', () => {
  assert.equal(formatCells([{ x: 3, y: 4 }], { '0:0': 'Lead' }), '4·5')
})

test('groupMeta carries the names of the group cells', () => {
  const group = createGroup(0, [{ x: 0, y: 0 }, { x: 1, y: 0 }])
  assert.equal(groupMeta(group), '2 cells · 1·1, 2·1')
  assert.equal(groupMeta(group, { '0:0': 'Lead' }), '2 cells · Lead, 2·1')
})

test('T191: a parameter owner is decided by cell overlap, not by the parameter alone', () => {
  const a = { ...createGroup(0, [{ x: 0, y: 0 }], 'transform', 'rotation') }
  const b = { ...createGroup(1, [{ x: 2, y: 2 }], 'transform', 'rotation') }
  const groups = [a, b]
  assert.equal(groupOwner(groups, a.id, 'transform', 'rotation', [{ x: 0, y: 0 }]), null, 'disjoint: no owner')
  assert.equal(groupOwner(groups, a.id, 'transform', 'rotation', [{ x: 2, y: 2 }])?.id, b.id, 'overlap: b owns it')
  assert.equal(groupOwner(groups, a.id, 'transform', 'rotation', [{ x: 1, y: 1 }]), null)
  assert.ok(overlapsCells([{ x: 1, y: 1 }], [{ x: 1, y: 1 }, { x: 2, y: 2 }]))
  assert.equal(overlapsCells([{ x: 1, y: 1 }], [{ x: 1, y: 2 }]), false)
})
