// metaball-presets.ts — Ticket05 study presets layered over the canonical cell resolver.
import type { CellOverride, GlobalCellDefaults } from './cell-field.ts'

export type MetaballStyle = 'organic' | 'tight' | 'diagonal' | 'ortho'

export const METABALL_PRESETS = {
  organic: {
    glyph: 'metaball-organic', label: 'Organic Circles',
    description: 'Mixed attraction with small isolated circles.',
    globals: { roundness: 1, goopDiameter: 0.55, goopForce: 0.8, goopDecay: 0.35, bridgePinch: 0.35 },
  },
  tight: {
    glyph: 'metaball-tight', label: 'Tight Bridges',
    description: 'High pinch keeps necks thin and tense.',
    globals: { roundness: 1, goopDiameter: 0.55, goopForce: 1, goopDecay: 0.45, bridgePinch: 0.9 },
  },
  diagonal: {
    glyph: 'metaball-diagonal', label: 'Diagonal Rounded Squares',
    description: 'Isolated rounded squares on a diagonal pattern; no empty-quadrant bridges.',
    globals: { roundness: 0.25, goopDiameter: 0, goopForce: 0, goopDecay: 0.35, bridgePinch: 0.1 },
  },
  ortho: {
    glyph: 'metaball-ortho', label: 'Ortho Maze & Halftone',
    description: 'Orthogonal maze with audio-ready per-cell size.',
    globals: { roundness: 0.35, goopDiameter: 0.75, goopForce: 1, goopDecay: 0.35, bridgePinch: 0.45 },
  },
} as const satisfies Record<MetaballStyle, { glyph: string; label: string; description: string; globals: Partial<GlobalCellDefaults> }>

export const metaballStyleForGlyph = (glyph: string): MetaballStyle | null => {
  for (const style of Object.keys(METABALL_PRESETS) as MetaballStyle[]) {
    if (METABALL_PRESETS[style].glyph === glyph) return style
  }
  return null
}

const hash = (x: number, y: number): number => {
  const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return value - Math.floor(value)
}

export const metaballCellOverride = (style: MetaballStyle, x: number, y: number): CellOverride | undefined => {
  if (style === 'organic') return { size: 0.55 + hash(x, y) * 0.45 }
  if (style === 'ortho') return { size: 0.75 + hash(x, y) * 0.3 }
  return undefined
}
