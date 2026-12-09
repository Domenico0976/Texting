// modulation-catalog.ts — scope-aware React-to property catalogue.
// Effects (Dancing...) are intentionally not in this list: they are a separate category and phase.
import { PROPERTY_PATHS, type PropertyPath } from './modulation.ts'
import { CELL_PROPERTIES, CELL_PROPERTY_NAMES } from './cell-field.ts'

export const SHAPE_TARGETS: PropertyPath[] = [
  'element.offsetX', 'element.offsetY', 'element.rotation', 'element.scale', 'element.opacity',
  'shape.goop', 'shape.goopProfile',
  'shape.padding', 'shape.cornerRadius', 'shape.innerRadius', 'grid.lineWidth',
]

export type CellTargetPath = Extract<PropertyPath,
  'cell.size' | 'cell.roundness' | 'cell.aspect' | 'cell.padding' | 'cell.offsetX' | 'cell.offsetY' |
  'cell.scale' | 'cell.rotation' | 'cell.opacity' | 'cell.cornerRadius' | 'cell.innerRadius' |
  'cell.goopForce'>

export type CellTargetContract = {
  channel: 'size' | 'roundness' | 'aspect' | 'padding' | 'movement-x' | 'movement-y' | 'scale' |
    'rotation' | 'opacity' | 'corner-radius' | 'inner-radius' | 'goop-force'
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
  'cell.goopForce': { channel: 'goop-force', requiresInk: true },
}

export const targetsForScope = (scope: 'shape' | 'cells'): PropertyPath[] =>
  (scope === 'shape' ? SHAPE_TARGETS : CELL_TARGETS).filter(isControlled)

export const isPropertyTarget = (target: string): target is PropertyPath => PROPERTY_PATHS.includes(target as PropertyPath)

/**
 * T148: the only paths a row may target. A target is controllable when this build has a knob that
 * writes that exact path; offering a parameter with no control is the defect the knob-first contract
 * exists to remove. Extend this list only together with the knob (T148/T149).
 */
export const CONTROLLED_PATHS: PropertyPath[] = [
  'element.offsetX', 'element.offsetY', 'element.rotation', 'element.scale', 'element.opacity',
  // T159: the goop surface is Force + Profile; everything else is internal (decay, reach) or dead.
  'shape.goop', 'shape.goopProfile', 'shape.padding', 'shape.cornerRadius', 'shape.innerRadius',
  // T149: one row per canonical Cells property. `cell.scale` and `cell.cornerRadius` are accepted
  // aliases of the size / roundness rows (see TARGET_ALIASES in cell-inspector.ts).
  'cell.size', 'cell.scale', 'cell.roundness', 'cell.cornerRadius', 'cell.aspect', 'cell.padding',
  'cell.innerRadius', 'cell.rotation', 'cell.opacity',
  'cell.goopForce',
  // T152: the Cells movement rows write the per-cell base offset.
  'cell.offsetX', 'cell.offsetY',
]

export const isControlled = (target: string): boolean =>
  (CONTROLLED_PATHS as string[]).includes(target)
