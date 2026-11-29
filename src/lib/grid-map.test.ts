import test from 'node:test'
import assert from 'node:assert/strict'
import { gridMetrics } from './grid-map.ts'

test('the pitch is the tightest axis after padding, and the grid is centred', () => {
  const g = gridMetrics(1600, 1000, 15, 15, 60, 1, 0, 0)
  // (1000 - 120) / 15 = 58.667 wins over the wider horizontal axis
  assert.equal(g.cellPx.toFixed(4), '58.6667')
  assert.equal(g.ox, (1600 - 15 * g.cellPx) / 2)
  assert.equal(g.oy, (1000 - 15 * g.cellPx) / 2)
})

test('offset moves the grid by the short side, like the shader', () => {
  const g = gridMetrics(1600, 1000, 15, 15, 60, 1, 0.1, -0.1)
  const base = gridMetrics(1600, 1000, 15, 15, 60, 1, 0, 0)
  assert.equal(g.ox, base.ox + 0.1 * 1000)
  assert.equal(g.oy, base.oy - 0.1 * 1000)
})

test('degenerate inputs never produce a zero pitch', () => {
  const g = gridMetrics(1600, 1000, 0, 0, 60, 1, 0, 0)
  assert.ok(g.cellPx >= 1)
  assert.ok(Number.isFinite(g.ox) && Number.isFinite(g.oy))
  const tiny = gridMetrics(10, 10, 32, 32, 60, 0.1, 0, 0)
  assert.equal(tiny.cellPx, 1)
})
