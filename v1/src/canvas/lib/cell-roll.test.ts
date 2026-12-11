import test from 'node:test'
import assert from 'node:assert/strict'
import { rollCells, type RollCell } from './cell-roll.ts'

const at = (x: number, y: number, id = x * 10 + y + 1, target = 1, fill = 1): RollCell => ({ id, x, y, target, fill })
const key = (c: { x: number; y: number }) => `${c.x}:${c.y}`

test('no move keeps the partition', () => {
  const cells = [at(1, 1), at(2, 3)]
  const out = rollCells(cells, 0, 0, 5, 5)
  assert.deepEqual(out.window.map(key).sort(), ['1:1', '2:3'])
  assert.deepEqual(out.apron, [])
})

test('a cell leaving the window keeps living in the apron, and comes back', () => {
  const start = [at(4, 2, 42)]
  const out = rollCells(start, 1, 0, 5, 5)
  assert.deepEqual(out.window, [])
  assert.deepEqual(out.apron.map((c) => ({ x: c.x, y: c.y, id: c.id })), [{ x: 5, y: 2, id: 42 }])
  const back = rollCells([...out.window, ...out.apron], -1, 0, 5, 5)
  assert.deepEqual(back.window.map((c) => ({ x: c.x, y: c.y, id: c.id })), [{ x: 4, y: 2, id: 42 }])
})

test('a cell from the left apron enters the window', () => {
  const out = rollCells([at(-1, 3, 7)], 1, 0, 5, 5)
  assert.deepEqual(out.window.map((c) => ({ x: c.x, y: c.y, id: c.id })), [{ x: 0, y: 3, id: 7 }])
})

test('the domain is periodic at 3x the grid', () => {
  const cells = [at(2, 2, 9)]
  const out = rollCells(cells, 3 * 5, 3 * 5, 5, 5)
  assert.deepEqual(out.window.map((c) => ({ x: c.x, y: c.y, id: c.id })), [{ x: 2, y: 2, id: 9 }])
})

test('target and fill travel with the cell', () => {
  const out = rollCells([at(0, 0, 3, 0.25, 0.75)], 2, 1, 5, 5)
  assert.deepEqual(out.window.map((c) => ({ x: c.x, y: c.y, target: c.target, fill: c.fill })), [{ x: 2, y: 1, target: 0.25, fill: 0.75 }])
})

test('the window occupant wins a destination collision', () => {
  // a window cell and an apron cell both land on 0:0 after +1 on x
  const window = at(0, 0, 1)
  const apron = at(-1, 0, 2)
  const out = rollCells([window, apron], 1, 0, 5, 5)
  const landed = out.window.find((c) => c.x === 1 && c.y === 0)
  assert.equal(landed?.id, 1, 'the cell that was in the window wins')
})

test('axes are independent', () => {
  const out = rollCells([at(1, 4, 5)], 0, 1, 5, 5)
  assert.deepEqual(out.apron.map((c) => ({ x: c.x, y: c.y })), [{ x: 1, y: 5 }])
})
