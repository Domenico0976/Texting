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
  'cell.attractionRange': 'goopDiameter',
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
  junction: ['innerRadius', 'goopDiameter', 'goopForce', 'goopDecay', 'bridgePinch'],
  kinetic: ['rotation', 'opacity'],
}

const stepFor = (min: number, max: number): number => {
  const span = max - min
  if (span <= 1) return 0.01
  if (span <= 6) return 0.05
  return 1
}

/** T135: shape target -> control prop. `shape.size` has no control and stays out
(dead row cut in T134): a bound shape.size modulation has nowhere to display. */
export const SHAPE_CONTROL_OF_TARGET: Record<string, string> = {
  'shape.goop': 'goop',
  'shape.goopDecay': 'goopDecay',
  'shape.goopHeight': 'goopHeight',
  'shape.goopProfile': 'goopProfile',
  'shape.goopStrength': 'goopStrength',
  'shape.joinAttack': 'joinAttack',
  'shape.joinRelease': 'joinRelease',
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

/** T131: Shape base rows for the no-selection state. Same layout as the
inspector rows, read-only: value and base coincide, nothing is overridden. */
export const cellBaseRows = (globals: GlobalCellDefaults): CellInspectorRow[] => {
  const base = resolveCellValues(globals)
  return CELL_PROPERTY_NAMES.map((property) => {
    const meta = CELL_PROPERTIES[property]
    return {
      property,
      label: meta.label,
      unit: meta.unit,
      min: meta.min,
      max: meta.max,
      step: stepFor(meta.min, meta.max),
      value: base[property],
      base: base[property],
      mixed: false,
      overridden: false,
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
): Map<number, CellOverride> => resetCellProperties(store, ids, CELL_PROPERTY_GROUPS[group])
