// cell-overrides.ts — sparse per-cell appearance values keyed by stable cell identity.
import { CELL_PROPERTY_NAMES, type CellOverride } from './cell-field.ts'

export type CellOverrideStore = ReadonlyMap<number, CellOverride>

const cloneOverride = (override: CellOverride): CellOverride => {
  const out: CellOverride = {}
  for (const name of CELL_PROPERTY_NAMES) if (override[name] !== undefined) out[name] = override[name]
  // T152: movement overrides are sparse base offsets, not appearance values.
  if (override.offsetX !== undefined) out.offsetX = override.offsetX
  if (override.offsetY !== undefined) out.offsetY = override.offsetY
  if (override.offsetMaskX !== undefined) out.offsetMaskX = override.offsetMaskX
  if (override.offsetMaskY !== undefined) out.offsetMaskY = override.offsetMaskY
  return out
}

const MOTION_KEYS = ['offsetX', 'offsetY', 'offsetMaskX', 'offsetMaskY'] as const

export const setCellOverride = (store: CellOverrideStore, id: number, patch: CellOverride): Map<number, CellOverride> => {
  const next = new Map<number, CellOverride>()
  for (const [key, value] of store) next.set(key, cloneOverride(value))
  const merged = { ...(next.get(id) ?? {}) }
  for (const name of CELL_PROPERTY_NAMES) {
    if (!Object.prototype.hasOwnProperty.call(patch, name)) continue
    if (patch[name] === undefined) delete merged[name]
    else merged[name] = patch[name]
  }
  for (const key of MOTION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue
    if (patch[key] === undefined) delete merged[key]
    else merged[key] = patch[key]
  }
  if (Object.keys(merged).length) next.set(id, merged)
  else next.delete(id)
  return next
}

export const clearCellOverride = (store: CellOverrideStore, id: number): Map<number, CellOverride> => {
  const next = new Map<number, CellOverride>()
  for (const [key, value] of store) if (key !== id) next.set(key, cloneOverride(value))
  return next
}

export const pruneOverrides = (store: CellOverrideStore, aliveIds: Iterable<number>): Map<number, CellOverride> => {
  const alive = new Set(aliveIds)
  const next = new Map<number, CellOverride>()
  for (const [id, override] of store) if (alive.has(id)) next.set(id, cloneOverride(override))
  return next
}
