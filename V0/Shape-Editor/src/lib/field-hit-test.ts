// field-hit-test.ts — pointer hit testing against the same effective packed field as the renderer.
import { samplePackedCellField, type FieldSampleInput } from './field.ts'

export type FieldHit = { x: number; y: number; distance: number; opacity: number }

/** Empty space returns null; junctions resolve to the nearest visible primitive. */
export const hitTestPackedField = (input: FieldSampleInput): FieldHit | null => {
  const sample = samplePackedCellField(input)
  if (sample.distance > 0 || sample.opacity <= 0.001 || !sample.cell) return null
  if (sample.cell.x < 0 || sample.cell.y < 0 || sample.cell.x >= input.cols || sample.cell.y >= input.rows) return null
  return { ...sample.cell, distance: sample.distance, opacity: sample.opacity }
}
