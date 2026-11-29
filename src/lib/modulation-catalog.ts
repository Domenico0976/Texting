// modulation-catalog.ts — scope-aware React-to property catalogue.
// Effects (Dancing...) are intentionally not in this list: they are a separate category and phase.
import { PROPERTY_PATHS, type PropertyPath } from './modulation.ts'

export const SHAPE_TARGETS: PropertyPath[] = [
  'shape.size', 'shape.goop', 'shape.goopHeight', 'shape.goopProfile', 'shape.goopStrength',
  'shape.padding', 'shape.cornerRadius', 'shape.innerRadius', 'grid.lineWidth',
]

export type CellTargetPath = Extract<PropertyPath,
  'cell.padding' | 'cell.offsetX' | 'cell.offsetY' | 'cell.scale' | 'cell.rotation' |
  'cell.opacity' | 'cell.cornerRadius' | 'cell.innerRadius'>

export type CellTargetContract = {
  channel: 'padding' | 'movement-x' | 'movement-y' | 'scale' | 'rotation' | 'opacity' | 'corner-radius' | 'inner-radius'
  requiresInk: true
  geometry?: 'free-convex-corner' | 'concave-fillet'
}

/** Real user-facing Cells paths. Legacy cell.size and the cell.offset alias stay internal. */
export const CELL_TARGETS: CellTargetPath[] = [
  'cell.padding', 'cell.offsetX', 'cell.offsetY', 'cell.scale',
  'cell.rotation', 'cell.opacity', 'cell.cornerRadius', 'cell.innerRadius',
]

export const CELL_TARGET_CONTRACTS: Record<CellTargetPath, CellTargetContract> = {
  'cell.padding': { channel: 'padding', requiresInk: true },
  'cell.offsetX': { channel: 'movement-x', requiresInk: true },
  'cell.offsetY': { channel: 'movement-y', requiresInk: true },
  'cell.scale': { channel: 'scale', requiresInk: true },
  'cell.rotation': { channel: 'rotation', requiresInk: true },
  'cell.opacity': { channel: 'opacity', requiresInk: true },
  'cell.cornerRadius': { channel: 'corner-radius', requiresInk: true, geometry: 'free-convex-corner' },
  'cell.innerRadius': { channel: 'inner-radius', requiresInk: true, geometry: 'concave-fillet' },
}

export const targetsForScope = (scope: 'shape' | 'cells'): PropertyPath[] =>
  scope === 'shape' ? SHAPE_TARGETS : CELL_TARGETS

export const isPropertyTarget = (target: string): target is PropertyPath => PROPERTY_PATHS.includes(target as PropertyPath)
