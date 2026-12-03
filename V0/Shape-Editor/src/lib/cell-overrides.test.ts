import test from 'node:test'
import assert from 'node:assert/strict'
import { clearCellOverride, pruneOverrides, setCellOverride } from './cell-overrides.ts'

test('cell overrides are sparse, immutable and keyed by stable identity', () => {
  const empty = new Map<number, { size?: number; opacity?: number }>()
  const first = setCellOverride(empty, 1, { size: 1.2 })
  assert.equal(empty.size, 0)
  assert.deepEqual(first.get(1), { size: 1.2 })

  const second = setCellOverride(first, 1, { opacity: 0.5 })
  assert.deepEqual(first.get(1), { size: 1.2 }, 'the previous store is not mutated')
  assert.deepEqual(second.get(1), { size: 1.2, opacity: 0.5 })

  const cleared = clearCellOverride(second, 1)
  assert.equal(cleared.has(1), false)
  assert.deepEqual(second.get(1), { size: 1.2, opacity: 0.5 })
})

test('pruning removes only overrides whose cell identity no longer exists', () => {
  const store = new Map([[1, { size: 1.2 }], [2, { opacity: 0.4 }], [3, { aspect: 0.5 }]])
  const pruned = pruneOverrides(store, [1, 3])
  assert.deepEqual([...pruned.keys()], [1, 3])
  assert.notEqual(pruned.get(1), store.get(1), 'override objects are cloned')
  assert.equal(store.has(2), true, 'the input store is not mutated')
})
