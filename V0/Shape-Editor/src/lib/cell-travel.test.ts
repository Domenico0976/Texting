import test from 'node:test'
import assert from 'node:assert/strict'
import { cellsToEdge, clampTravel, stepOffset, travelPosition, travelRange, wrapIndex } from './cell-travel.ts'

test('the travel range is derived from the grid and the starting cell', () => {
  // 32 columns, cell at column 10: 21 to the right, 10 to the left
  assert.equal(cellsToEdge(10, 32, 1), 21)
  assert.equal(cellsToEdge(10, 32, -1), 10)
  assert.deepEqual(travelRange(10, 32, 1), [0, 21])
  // corners
  assert.equal(cellsToEdge(0, 32, -1), 0)
  assert.equal(cellsToEdge(31, 32, 1), 0)
  // degenerate grids never produce a negative range
  assert.equal(cellsToEdge(0, 1, 1), 0)
  assert.equal(cellsToEdge(5, 0, 1), 0)
  // garbage in, a safe range out
  assert.equal(cellsToEdge(Number.NaN, 32, 1), 31)
})

test('a wrapped index stays on the grid (pacman)', () => {
  assert.equal(wrapIndex(33, 32), 1)
  assert.equal(wrapIndex(-1, 32), 31)
  assert.equal(wrapIndex(32, 32), 0)
  assert.equal(wrapIndex(-32, 32), 0)
  assert.equal(wrapIndex(0, 0), 0)
})

test('stop clamps at the edge, loop wraps onto the same row', () => {
  // from column 30 on a 32 grid: 1 cell to the right, then the edge
  assert.equal(travelPosition(30, 1, 32, 1, 'stop'), 31)
  assert.equal(travelPosition(30, 5, 32, 1, 'stop'), 31, 'travel beyond the range is clamped')
  assert.equal(travelPosition(30, 1, 32, 1, 'loop'), 31)
  assert.equal(travelPosition(31, 1, 32, 1, 'loop'), 0, 'leaving right comes back on the left')
  assert.equal(travelPosition(0, 1, 32, -1, 'loop'), 31, 'leaving left comes back on the right')
  assert.equal(travelPosition(0, 3, 32, -1, 'loop'), 29, 'loop is not limited by the edge distance: it wraps')
})

test('the travelled value never leaves the tool range', () => {
  for (const edge of ['stop', 'loop'] as const) {
    for (const direction of [1, -1] as const) {
      for (const travel of [-5, 0, 1, 20, 999]) {
        const pos = travelPosition(10, travel, 32, direction, edge)
        assert.ok(pos >= 0 && pos <= 31, `${edge}/${direction}/${travel} -> ${pos}`)
      }
    }
  }
})

test('movement steps: stop ends at the range, loop ignores it, ping-pong bounces', () => {
  assert.equal(stepOffset(0, 3, 15, 'stop'), 0)
  assert.equal(stepOffset(2, 3, 15, 'stop'), 2)
  assert.equal(stepOffset(9, 3, 15, 'stop'), 3, 'stop cannot pass the range')
  assert.equal(stepOffset(5, 3, 15, 'loop'), 5)
  assert.equal(stepOffset(17, 3, 15, 'loop'), 17, 'loop ignores the range and never folds back on itself')
  assert.equal(stepOffset(3, 3, 15, 'pingpong'), 3, 'out to the range')
  assert.equal(stepOffset(4, 3, 15, 'pingpong'), 2, 'and back')
  assert.equal(stepOffset(6, 3, 15, 'pingpong'), 0)
  assert.equal(stepOffset(7, 3, 15, 'pingpong'), 1)
  assert.equal(stepOffset(4, 0, 15, 'pingpong'), 0, 'no range, no bounce')
  assert.equal(stepOffset(-2, 3, 15, 'stop'), 0)
  // the range is a ceiling in cells and can be fractional: a knob at 12.5% of 2 cells is 0.25
  assert.equal(stepOffset(1, 0.25, 15, 'stop'), 0.25)
  assert.equal(stepOffset(3, 0.25, 15, 'stop'), 0.25)
  assert.equal(stepOffset(1, 1.5, 15, 'stop'), 1)
  assert.equal(stepOffset(2, 1.5, 15, 'stop'), 1.5)
  for (const edge of ['stop', 'pingpong'] as const) {
    for (const steps of [0, 1, 7, 999]) {
      const off = stepOffset(steps, 4, 15, edge)
      assert.ok(off >= 0 && off <= 4, `${edge}/${steps} -> ${off}`)
    }
  }
  assert.equal(stepOffset(999, 4, 15, 'loop'), 999, 'loop keeps travelling, the shader wraps the position')
})

test('loop is a position rule: the offset never steps back and the position repeats every grid', () => {
  let prev = -1
  for (let s = 0; s < 40; s++) {
    const off = stepOffset(s, 4, 15, 'loop')
    assert.equal(off, s, 'one onset, one cell: no modulo on the travel')
    assert.ok(off > prev, `loop travel fell back at step ${s}`)
    prev = off
    assert.equal(off % 15, s % 15, 'the position on the grid comes home every cycle')
  }
})

test('only stop and pingpong clamp the offset; loop is left unbounded for the shader', () => {
  assert.equal(clampTravel(17, 0, 3, false), 3)
  assert.equal(clampTravel(-17, 0, 3, false), 0)
  assert.equal(clampTravel(17, 0, 3, true), 17, 'loop: the shader mod() wraps, the CPU must not fold it')
  assert.equal(clampTravel(-17, 0, 3, true), -17)
})
