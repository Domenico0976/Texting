// modulation-catalog.ts — scope-aware React-to property catalogue.
// Effects (Dancing...) are intentionally not in this list: they are a separate category and phase.
import { PROPERTY_PATHS, type PropertyPath } from './modulation.ts'
import { CELL_PROPERTIES, CELL_PROPERTY_NAMES } from './cell-field.ts'

export const SHAPE_TARGETS: PropertyPath[] = [
  'shape.size', 'shape.goop', 'shape.goopDecay', 'shape.goopHeight', 'shape.goopProfile', 'shape.goopStrength',
  'shape.joinAttack', 'shape.joinRelease',
  'shape.padding', 'shape.cornerRadius', 'shape.innerRadius', 'grid.lineWidth',
]

export type CellTargetPath = Extract<PropertyPath,
  'cell.size' | 'cell.roundness' | 'cell.aspect' | 'cell.padding' | 'cell.offsetX' | 'cell.offsetY' |
  'cell.scale' | 'cell.rotation' | 'cell.opacity' | 'cell.cornerRadius' | 'cell.innerRadius' |
  'cell.goopDiameter' | 'cell.goopForce' | 'cell.goopDecay' | 'cell.bridgePinch'>

export type CellTargetContract = {
  channel: 'size' | 'roundness' | 'aspect' | 'padding' | 'movement-x' | 'movement-y' | 'scale' |
    'rotation' | 'opacity' | 'corner-radius' | 'inner-radius' | 'goop-diameter' |
    'goop-force' | 'goop-decay' | 'bridge-pinch'
  requiresInk: true
  geometry?: 'free-convex-corner' | 'concave-fillet'
}

const APPEARANCE_TARGETS = CELL_PROPERTY_NAMES.map((name) => CELL_PROPERTIES[name].target) as CellTargetPath[]

/** Real user-facing Cells paths come from the canonical registry; legacy aliases stay accepted but hidden. */
export const CELL_TARGETS: CellTargetPath[] = [
  ...APPEARANCE_TARGETS, 'cell.offsetX', 'cell.offsetY',
]

export const CELL_TARGET_CONTRACTS: Record<CellTargetPath, CellTargetContract> = {
  'cell.size': { channel: 'size', requiresInk: true },
  'cell.roundness': { channel: 'roundness', requiresInk: true },
  'cell.aspect': { channel: 'aspect', requiresInk: true },
  'cell.padding': { channel: 'padding', requiresInk: true },
  'cell.offsetX': { channel: 'movement-x', requiresInk: true },
  'cell.offsetY': { channel: 'movement-y', requiresInk: true },
  'cell.scale': { channel: 'scale', requiresInk: true },
  'cell.rotation': { channel: 'rotation', requiresInk: true },
  'cell.opacity': { channel: 'opacity', requiresInk: true },
  'cell.cornerRadius': { channel: 'corner-radius', requiresInk: true, geometry: 'free-convex-corner' },
  'cell.innerRadius': { channel: 'inner-radius', requiresInk: true, geometry: 'concave-fillet' },
  'cell.goopDiameter': { channel: 'goop-diameter', requiresInk: true },
  'cell.goopForce': { channel: 'goop-force', requiresInk: true },
  'cell.goopDecay': { channel: 'goop-decay', requiresInk: true },
  'cell.bridgePinch': { channel: 'bridge-pinch', requiresInk: true },
}

export const targetsForScope = (scope: 'shape' | 'cells'): PropertyPath[] =>
  scope === 'shape' ? SHAPE_TARGETS : CELL_TARGETS

export const isPropertyTarget = (target: string): target is PropertyPath => PROPERTY_PATHS.includes(target as PropertyPath)
