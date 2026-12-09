// cell-inspector.ts — pure view-model for the Cells inspector. Selection is a list of stable ids.
import { CELL_PROPERTIES, CELL_PROPERTY_NAMES, resolveCellValues, type CellOverride, type CellPropertyName, type GlobalCellDefaults } from './cell-field.ts'
import { pruneOverrides, setCellOverride, type CellOverrideStore } from './cell-overrides.ts'

const TARGET_ALIASES: Record<string, CellPropertyName> = {
  'cell.size': 'size',
  'cell.scale': 'size',
  'cell.cornerRadius': 'roundness',
  'cell.rotation': 'rotation',
  'cell.opacity': 'opacity',
  'cell.padding': 'padding',
  'cell.innerRadius': 'innerRadius',
  'cell.orthoAttraction': 'goopForce',
  'cell.diagAttraction': 'goopForce',
}

export const canonicalCellProperty = (target: string): CellPropertyName | null => {
  if (target.startsWith('cell.') && target.slice(5) in CELL_PROPERTIES) return target.slice(5) as CellPropertyName
  return TARGET_ALIASES[target] ?? null
}

export type CellInspectorRow = {
  property: CellPropertyName
  label: string
  unit: string
  min: number
  max: number
  step: number
  value: number
  base: number
  mixed: boolean
  overridden: boolean
}

/** T92: per-group reset scopes. Each property belongs to exactly one group. */
export type CellPropertyGroup = 'geometry' | 'junction' | 'kinetic'
export const CELL_PROPERTY_GROUPS: Record<CellPropertyGroup, readonly CellPropertyName[]> = {
  geometry: ['size', 'roundness', 'aspect', 'padding'],
  // T159: the junction group keeps the inner radius and the per-cell goop force (the opt-out)
  junction: ['innerRadius', 'goopForce'],
  kinetic: ['rotation', 'opacity'],
}

const stepFor = (min: number, max: number): number => {
  const span = max - min
  if (span <= 1) return 0.01
  if (span <= 6) return 0.05
  return 1
}

/** T135: shape target -> control prop. AS-11 retired `shape.size`: whole-shape scale is
`element.scale`, so every remaining shape target maps to a visible control. T159: the goop surface
is Force + Profile only. */
export const SHAPE_CONTROL_OF_TARGET: Record<string, string> = {
  'shape.goop': 'goop',
  'shape.goopProfile': 'goopProfile',
  'shape.padding': 'padding',
  'shape.cornerRadius': 'cornerRadius',
  'shape.innerRadius': 'innerRadius',
}

export const cellInspectorRows = (
  ids: readonly number[],
  globals: GlobalCellDefaults,
  overrides: CellOverrideStore,
): CellInspectorRow[] => {
  const valid = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))]
  if (!valid.length) return []
  const base = resolveCellValues(globals)
  return CELL_PROPERTY_NAMES.map((property) => {
    const meta = CELL_PROPERTIES[property]
    const values = valid.map((id) => resolveCellValues(globals, overrides.get(id))[property])
    return {
      property,
      label: meta.label,
      unit: meta.unit,
      min: meta.min,
      max: meta.max,
      step: stepFor(meta.min, meta.max),
      value: values[0],
      base: base[property],
      mixed: values.some((value) => Math.abs(value - values[0]) > 1e-6),
      overridden: valid.some((id) => overrides.get(id)?.[property] !== undefined),
    }
  })
}

export const applyCellPatch = (
  store: CellOverrideStore,
  ids: readonly number[],
  patch: CellOverride,
): Map<number, CellOverride> => {
  let next = pruneOverrides(store, store.keys())
  for (const id of new Set(ids)) if (Number.isInteger(id) && id > 0) next = setCellOverride(next, id, patch)
  return next
}

/** T152: per-cell movement base rows. They share the inspector row shape but write motion keys. */
export type CellMotionProperty = 'offsetX' | 'offsetY'
export type CellMotionRow = {
  property: CellMotionProperty
  label: string
  unit: string
  min: number
  max: number
  step: number
  value: number
  base: number
  mixed: boolean
  overridden: boolean
}

export const CELL_MOTION_PROPERTIES: readonly CellMotionProperty[] = ['offsetX', 'offsetY']

export const cellMotionRows = (
  ids: readonly number[],
  overrides: CellOverrideStore,
): CellMotionRow[] => {
  const valid = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))]
  if (!valid.length) return []
  const finite = (value: unknown): number => Number.isFinite(Number(value)) ? Number(value) : 0
  return CELL_MOTION_PROPERTIES.map((property) => {
    const values = valid.map((id) => finite(overrides.get(id)?.[property]))
    return {
      property,
      label: property === 'offsetX' ? 'Offset X' : 'Offset Y',
      unit: 'cells',
      min: -1,
      max: 1,
      step: 0.05,
      value: values[0],
      base: 0,
      mixed: values.some((value) => Math.abs(value - values[0]) > 1e-6),
      overridden: valid.some((id) => overrides.get(id)?.[property] !== undefined),
    }
  })
}

/** Remove the given properties from every selected cell, leaving the rest of the override intact. */
export const resetCellProperties = (
  store: CellOverrideStore,
  ids: readonly number[],
  properties: readonly CellPropertyName[],
): Map<number, CellOverride> => {
  const patch: CellOverride = {}
  for (const property of properties) patch[property] = undefined
  return applyCellPatch(store, ids, patch)
}

export const resetCellGroup = (
  store: CellOverrideStore,
  ids: readonly number[],
  group: CellPropertyGroup,
): Map<number, CellOverride> => {
  const patch: CellOverride = {}
  for (const property of CELL_PROPERTY_GROUPS[group]) patch[property] = undefined
  // The kinetic group owns the movement bases too (T152).
  if (group === 'kinetic') {
    patch.offsetX = undefined
    patch.offsetY = undefined
    patch.offsetMaskX = undefined
    patch.offsetMaskY = undefined
  }
  return applyCellPatch(store, ids, patch)
}
