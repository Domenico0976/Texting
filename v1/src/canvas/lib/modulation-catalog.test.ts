import test from 'node:test'
import assert from 'node:assert/strict'
import { CONTROLLED_PATHS, isControlled, targetsForScope } from './modulation-catalog.ts'
import { REACT_TREE } from '../../audio/reactTo.ts'

test('the controlled list holds only real property paths and no duplicates', () => {
  assert.equal(new Set(CONTROLLED_PATHS).size, CONTROLLED_PATHS.length)
  for (const path of CONTROLLED_PATHS) assert.ok(isControlled(path), path)
})

test('the picker offers only paths that have a knob in this build', () => {
  const offered = REACT_TREE.flatMap((element) => element.branches.flatMap((branch) => branch.leaves))
    .filter((leaf) => leaf.wired)
  assert.ok(offered.length > 0, 'the picker must offer something')
  for (const leaf of offered) {
    assert.ok(leaf.target, `${leaf.id} is wired without a target`)
    assert.ok(isControlled(leaf.target!), `${leaf.target} is offered but has no control`)
  }
})

test('an offered leaf that lost its control says why instead of vanishing', () => {
  const gone = REACT_TREE.flatMap((element) => element.branches.flatMap((branch) => branch.leaves))
    .filter((leaf) => !leaf.wired && leaf.target && !isControlled(leaf.target))
  for (const leaf of gone) assert.match(leaf.note ?? '', /no knob/i)
})

test('scope filtering never leaks an uncontrolled path', () => {
  for (const scope of ['shape', 'cells'] as const) {
    for (const path of targetsForScope(scope)) assert.ok(isControlled(path), `${scope}: ${path}`)
  }
})

test('T149: the cells scope offers every appearance row and hides the movement offsets', () => {
  const cells = targetsForScope('cells')
  assert.ok(cells.length >= 7, 'the cells scope has rows again')
  for (const path of ['cell.size', 'cell.rotation', 'cell.opacity', 'cell.padding']) {
    assert.ok(cells.includes(path as never), `${path} must be offered by the scope list`)
  }
  const cellLeaves = REACT_TREE.find((element) => element.id === 'cell')!
    .branches.flatMap((branch) => branch.leaves)
  for (const id of ['scale', 'rotation', 'opacity', 'cornerRadius', 'padding', 'offsetX', 'offsetY']) {
    assert.equal(cellLeaves.find((leaf) => leaf.id === id)?.wired, true, `${id} must be offered by the picker`)
  }
})

test('T159: the goop knobs are offered and grid.lineWidth stays out', () => {
  const shape = targetsForScope('shape')
  for (const path of ['shape.goop', 'shape.goopProfile']) {
    assert.ok(shape.includes(path as never), `${path} must be offered: it is the goop surface`)
  }
  // §12: the grid line is the frame, not ink. No knob, no target.
  assert.equal(isControlled('grid.lineWidth'), false)
  assert.equal(shape.includes('grid.lineWidth'), false)
})
