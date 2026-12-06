import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCellLive, buildModulatedMap } from './modulated-feed.ts'

const mod = (over: Record<string, unknown>) => ({
  target: 'shape.goop', source: 'dB', scope: 'shape' as const, applied: true, delta: 0.2, cells: [],
  ...over,
})

test('global map keeps legacy gridWidth and maps every writable shape target', () => {
  const out = buildModulatedMap([mod({ target: 'grid.lineWidth', delta: 0.1 }), mod({})])
  assert.deepEqual(out.gridWidth, { delta: 0.1, source: 'dB' })
  assert.deepEqual(out.goop, { delta: 0.2, source: 'dB' })
})

test('global map drops unapplied, zero-delta and control-less targets', () => {
  const out = buildModulatedMap([
    mod({ applied: false }),
    mod({ delta: 0 }),
    mod({ target: 'shape.size', delta: 0.5 }),
    mod({ target: 'cell.goopDiameter', scope: 'cells', delta: 0.5 }),
  ])
  assert.deepEqual(out, {})
})

test('global map sums deltas on the same control like the engine does', () => {
  const out = buildModulatedMap([mod({}), mod({ delta: 0.3 })])
  assert.equal(out.goop.delta, 0.5)
})

test('cell live keys per coord and target and sums stacked mods', () => {
  const map = buildCellLive([
    mod({ target: 'cell.goopDiameter', scope: 'cells', delta: 0.2, cells: [{ x: 1, y: 2 }] }),
    mod({ target: 'cell.goopDiameter', scope: 'cells', delta: 0.1, cells: [{ x: 1, y: 2 }] }),
    mod({ target: 'cell.goopDiameter', scope: 'cells', delta: 0.4, cells: [{ x: 3, y: 4 }] }),
  ])
  assert.ok(Math.abs((map.get('1:2|cell.goopDiameter')?.delta ?? 0) - 0.3) < 1e-9)
  assert.equal(map.get('3:4|cell.goopDiameter')?.delta, 0.4)
  assert.equal(map.size, 2)
})

test('cell live ignores shape scope, unapplied and zero-delta mods', () => {
  const map = buildCellLive([
    mod({ target: 'shape.goop', delta: 0.5 }),
    mod({ target: 'cell.size', scope: 'cells', applied: false, delta: 0.5, cells: [{ x: 0, y: 0 }] }),
    mod({ target: 'cell.size', scope: 'cells', delta: 0, cells: [{ x: 0, y: 0 }] }),
  ])
  assert.equal(map.size, 0)
})
