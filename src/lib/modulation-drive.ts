// modulation-drive.ts — T81: the legacy #0 size drive exists only when no preset row is active.
export const legacySizeDrive = (input: {
  hasRowMod: boolean
  shapeOn: boolean
  audioActive: boolean
  amount: number
}): { cell: number; shape: number } => {
  if (input.hasRowMod || !input.audioActive) return { cell: 0, shape: 0 }
  return {
    cell: input.shapeOn ? 0 : input.amount,
    shape: input.shapeOn ? input.amount : 0,
  }
}
