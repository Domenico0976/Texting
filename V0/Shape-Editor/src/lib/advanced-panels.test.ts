import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ADVANCED_PANEL_BY_SECTION,
  ADVANCED_PANEL_TITLES,
  closeAdvancedPanel,
  initialAdvancedPanelState,
  isAdvancedPanelOpen,
  linkedJunctionProps,
  openAdvancedPanel,
  toggleAdvancedPanel,
} from './advanced-panels.ts'

test('at most one advanced panel is open, and opening another replaces it', () => {
  const junction = openAdvancedPanel(initialAdvancedPanelState, 'junctions')
  assert.equal(junction.open, 'junctions')
  assert.equal(isAdvancedPanelOpen(junction, 'junctions'), true)
  assert.equal(isAdvancedPanelOpen(junction, 'corners'), false)

  const corners = openAdvancedPanel(junction, 'corners')
  assert.equal(corners.open, 'corners')
  assert.equal(isAdvancedPanelOpen(corners, 'junctions'), false)

  assert.equal(openAdvancedPanel(junction, 'junctions'), junction, 'opening the same panel is a no-op')
})

test('close only closes the matching panel and leaves the other state untouched', () => {
  const state = { open: 'junctions' as const }
  assert.equal(closeAdvancedPanel(state, 'corners'), state)
  assert.deepEqual(closeAdvancedPanel(state, 'junctions'), { open: null })
  assert.deepEqual(closeAdvancedPanel(initialAdvancedPanelState, 'junctions'), { open: null })
})

test('toggle opens and closes the same panel', () => {
  const open = toggleAdvancedPanel(initialAdvancedPanelState, 'corners')
  assert.deepEqual(open, { open: 'corners' })
  assert.deepEqual(toggleAdvancedPanel(open, 'corners'), { open: null })
  assert.deepEqual(toggleAdvancedPanel(open, 'junctions'), { open: 'junctions' })
})

test('the junction link only lights up while the Junctions panel is open', () => {
  assert.deepEqual(linkedJunctionProps({ open: null }), [])
  assert.deepEqual(linkedJunctionProps({ open: 'corners' }), [])
  assert.deepEqual(linkedJunctionProps({ open: 'junctions' }), ['goop', 'goopStrength', 'goopDecay', 'goopProfile'])
})

test('section mapping and titles name the two panels', () => {
  assert.equal(ADVANCED_PANEL_BY_SECTION.Glyph, 'junctions')
  assert.equal(ADVANCED_PANEL_BY_SECTION.Corners, 'corners')
  assert.equal(ADVANCED_PANEL_TITLES.junctions, 'Junctions & Merge profile')
  assert.equal(ADVANCED_PANEL_TITLES.corners, 'Corners & Silhouette')
})
