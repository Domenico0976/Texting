// cell-audio.ts — adapter from the legacy runtime channels to canonical effective-cell deltas.
import type { CellAudioDelta } from './cell-field.ts'
import type { CellModulation } from './preset-runtime.ts'

export const canonicalCellAudio = (cell: CellModulation): CellAudioDelta => ({
  size: -cell.scaleDelta,
  roundness: cell.roundnessDelta - 2 * cell.radiusDelta,
  aspect: cell.aspectDelta,
  rotation: cell.rotationDelta,
  opacity: -cell.alphaDelta,
  padding: cell.paddingDelta,
  innerRadius: -cell.innerRadiusDelta,
  goopDiameter: cell.goopDiameterDelta,
  goopForce: cell.goopForceDelta,
  goopDecay: cell.goopDecayDelta,
  bridgePinch: cell.bridgePinchDelta,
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
