// cell-audio.ts — adapter from the legacy runtime channels to canonical effective-cell deltas.
import type { CellAudioDelta } from './cell-field.ts'
import type { CellModulation } from './preset-runtime.ts'

export const canonicalCellAudio = (cell: CellModulation): CellAudioDelta => ({
  size: -cell.scaleDelta,
  roundness: cell.roundnessDelta - 2 * cell.radiusDelta,
  aspect: cell.aspectDelta,
  rotation: cell.rotationDelta,
  opacity: -cell.alphaDelta,
  offsetX: cell.offsetX,
  offsetY: cell.offsetY,
  offsetMaskX: cell.offsetMaskX,
  offsetMaskY: cell.offsetMaskY,
  offsetWrapX: cell.offsetWrapX,
  offsetWrapY: cell.offsetWrapY,
  padding: cell.paddingDelta,
  innerRadius: -cell.innerRadiusDelta,
  goopForce: cell.goopForceDelta,
  // T208: range absolutes already live in canonical units
  ...(cell.absolute ? { absolute: cell.absolute } : {}),
})

/** Key audio by stable identity before movement commits the destination grid. */
export const cellAudioByIdentity = (
  cells: Readonly<Record<string, CellModulation>>,
  idAt: (coordinateKey: string) => number,
): Map<number, CellAudioDelta> => {
  const out = new Map<number, CellAudioDelta>()
  for (const [key, cell] of Object.entries(cells)) {
    if (!cell.active) continue
    const id = idAt(key)
    if (!Number.isInteger(id) || id <= 0) continue
    out.set(id, canonicalCellAudio(cell))
  }
  return out
}
