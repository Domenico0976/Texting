// advanced-panels.ts — T92: at most one advanced inspector panel open at a time.
export type AdvancedPanelId = 'junctions' | 'corners'
export type AdvancedPanelState = { open: AdvancedPanelId | null }

export const initialAdvancedPanelState: AdvancedPanelState = { open: null }

export const ADVANCED_PANEL_TITLES: Record<AdvancedPanelId, string> = {
  junctions: 'Junctions & Merge profile',
  corners: 'Corners & Silhouette',
}

/** Section title -> the advanced panel that owns its `advanced: true` controls. */
export const ADVANCED_PANEL_BY_SECTION: Record<string, AdvancedPanelId> = {
  Glyph: 'junctions',
  Corners: 'corners',
}

/** Simple Glyph knobs that belong to the junction system; highlighted while the Junctions panel is open. */
export const JUNCTION_LINKED_PROPS = ['goop', 'goopStrength', 'goopDecay', 'goopProfile'] as const

export const isAdvancedPanelOpen = (state: AdvancedPanelState, id: AdvancedPanelId): boolean =>
  state.open === id

export const openAdvancedPanel = (state: AdvancedPanelState, id: AdvancedPanelId): AdvancedPanelState =>
  state.open === id ? state : { open: id }

export const closeAdvancedPanel = (state: AdvancedPanelState, id: AdvancedPanelId): AdvancedPanelState =>
  state.open === id ? { open: null } : state

export const toggleAdvancedPanel = (state: AdvancedPanelState, id: AdvancedPanelId): AdvancedPanelState =>
  state.open === id ? { open: null } : { open: id }

/** Visual coupling only: values stay independent, the panel never writes them. */
export const linkedJunctionProps = (state: AdvancedPanelState): readonly string[] =>
  state.open === 'junctions' ? JUNCTION_LINKED_PROPS : []
