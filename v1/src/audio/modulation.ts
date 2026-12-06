export type Source = 'level' | 'kick' | 'bass'
export type TargetId = 'offsetX' | 'offsetY' | 'scale' | 'rotation' | 'opacity' | 'padding' | 'goop' | 'hueShift'

export type ModRow = {
  id: string
  target: TargetId
  source: Source
  sensitivity: number
  amount: number
  frequency: number
}

export const TARGETS: Record<
  TargetId,
  { label: string; path: string; base: number; amount: number; min: number; max: number; unit?: string }
> = {
  offsetX: { label: 'Offset X', path: 'shape.transform.offset.x', base: 0, amount: 12, min: -12, max: 12 },
  offsetY: { label: 'Offset Y', path: 'shape.transform.offset.y', base: 0, amount: 12, min: -12, max: 12 },
  scale: { label: 'Scale', path: 'shape.transform.scale', base: 1, amount: 0.6, min: 0, max: 1.6 },
  rotation: { label: 'Rotation', path: 'shape.transform.rotation', base: 0, amount: 90, min: -180, max: 180, unit: '°' },
  opacity: { label: 'Opacity', path: 'shape.transform.opacity', base: 1, amount: -0.8, min: 0, max: 1 },
  padding: { label: 'Padding', path: 'shape.transform.padding', base: 0, amount: 24, min: 0, max: 40 },
  goop: { label: 'Goop', path: 'shape.look.goop', base: 0.35, amount: 0.5, min: 0, max: 1 },
  hueShift: { label: 'Hue shift', path: 'shape.look.hueShift', base: 0, amount: 120, min: -180, max: 180, unit: '°' },
}

export const SOURCES: Array<{ id: Source; label: string }> = [
  { id: 'level', label: 'Level' },
  { id: 'kick', label: 'Kick' },
  { id: 'bass', label: 'Bass' },
]

export const DEFAULT_ROWS: ModRow[] = [
  { id: 'row-pulse', target: 'scale', source: 'level', sensitivity: 0.6, amount: 0.4, frequency: 0.5 },
  { id: 'row-bass', target: 'goop', source: 'bass', sensitivity: 0.7, amount: 0.4, frequency: 0.4 },
  { id: 'row-kick', target: 'offsetY', source: 'kick', sensitivity: 0.5, amount: 8, frequency: 0.6 },
]

export function resolveRows(
  rows: ModRow[],
  levels: Record<Source, number>,
  smooth: Record<string, number>,
): Partial<Record<TargetId, number>> {
  const deltas: Partial<Record<TargetId, number>> = {}
  for (const row of rows) {
    const raw = levels[row.source] ?? 0
    const prev = smooth[row.id] ?? 0
    const coefficient = 0.08 + row.frequency * 0.5
    const next = prev + (raw - prev) * Math.min(1, coefficient)
    smooth[row.id] = next
    const delta = next * row.sensitivity * row.amount
    deltas[row.target] = (deltas[row.target] ?? 0) + delta
  }
  return deltas
}

export function makeRow(target: TargetId): ModRow {
  const meta = TARGETS[target]
  return {
    id: `row-${target}-${Math.random().toString(36).slice(2, 7)}`,
    target,
    source: 'level',
    sensitivity: 0.6,
    amount: meta.amount,
    frequency: 0.5,
  }
}
