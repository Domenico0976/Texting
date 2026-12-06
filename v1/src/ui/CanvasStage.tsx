// CanvasStage.tsx — V1 canvas host. The ink modulation lives inside Quoin
// (`../canvas/components/main`): `audioEngine.update` runs on the frame loop,
// `presetRows` compile through `preset-runtime` into cell/shape deltas. This
// wrapper only passes base visual props plus the live engine and rows. It
// never CSS-transforms the canvas: the V0 kinetic grid redistributes
// quadrants, it does not scale the whole grid.
import Quoin, { type GridOps } from '../canvas/components/main'
import type { AudioEngine, CellAudioDebug, CellCoord } from '../canvas/lib/audio'
import type { PresetRow } from '../canvas/lib/preset-row'
import type { ToolId } from './Toolbar'

export type CanvasLook = 'custom' | 'paper' | 'night' | 'blueprint' | 'riso' | 'mint'
export type GlyphId = 'reference' | 'heart' | 'arrow' | 'smiley' | 'A' | 'S' | 'random' | 'clear'

export function CanvasStage({
  tool = 'draw',
  glyph = 'heart',
  columns = 5,
  rows = 5,
  audioEngine = null,
  presetRows = [],
  goop = 0.35,
  padding = 0,
  brushSize = 1,
  offsetX = 0,
  offsetY = 0,
  cellSize = 1,
  cellRotation = 0,
  cellOpacity = 1,
  cornerRadius = 1,
  innerRadius = 1,
  ink = '#202020',
  paper = '#E8E5E8',
  look = 'paper',
  gridlines = true,
  vignette = 0.15,
  lineOpacity = 0.9,
  resolutionScale = 1,
  invert = false,
  shiftErase = true,
  hover = 1,
  flash = 0.6,
  strokeSmooth = 0,
  strokeMode = 'freehand',
  onAudioDebug,
  onCellSelect,
  gridRef,
  svgExportRef,
}: {
  tool?: ToolId
  glyph?: GlyphId
  columns?: number
  rows?: number
  audioEngine?: AudioEngine | null
  presetRows?: PresetRow[]
  goop?: number
  padding?: number
  brushSize?: number
  /** whole-grid pan, viewport fraction (cells / grid span) */
  offsetX?: number
  offsetY?: number
  /** per-cell base: size 0..1.6, rotation degrees, opacity 0..1 */
  cellSize?: number
  cellRotation?: number
  cellOpacity?: number
  /** corner system base, prop units 0..1 (engine halves) */
  cornerRadius?: number
  innerRadius?: number
  ink?: string
  paper?: string
  look?: CanvasLook
  gridlines?: boolean
  vignette?: number
  lineOpacity?: number
  resolutionScale?: number
  invert?: boolean
  shiftErase?: boolean
  /** hover stamp strength 0..1 (0 hides the preview) */
  hover?: number
  /** paint flash strength 0..1 */
  flash?: number
  strokeSmooth?: number
  strokeMode?: 'freehand' | 'dots'
  onAudioDebug?: (debug: CellAudioDebug) => void
  onCellSelect?: (cell: CellCoord | null) => void
  gridRef?: { current: GridOps | null }
  svgExportRef?: { current: (() => Promise<string>) | null }
}) {
  // Hover preview: the stamp cells mix toward the color of what the press
  // will do — ink for draw, paper for erase, violet flip for toggle.
  const hoverColor =
    tool === 'draw' ? '#202020' : tool === 'erase' ? '#E8E5E8' : tool === 'toggle' ? '#8B5CF6' : '#ff5a3c'
  return (
    <div className="h-full w-full">
      <Quoin
        glyph={glyph}
        columns={columns}
        rows={rows}
        look={look}
        inkColor={ink}
        paperColor={paper}
        lineFollowsInk={false}
        tool={tool}
        brushSize={Math.max(1, Math.round(brushSize))}
        offsetX={offsetX}
        offsetY={offsetY}
        cellSize={cellSize}
        cellRotation={cellRotation}
        cellOpacity={cellOpacity}
        cornerRadius={cornerRadius}
        innerRadius={innerRadius}
        gridlines={gridlines}
        vignette={vignette}
        lineOpacity={lineOpacity}
        resolutionScale={resolutionScale}
        invert={invert}
        shiftErase={shiftErase}
        hover={hover}
        hoverColor={hoverColor}
        paintFlash={flash}
        strokeSmooth={strokeSmooth}
        strokeMode={strokeMode}
        onAudioDebug={onAudioDebug}
        onCellSelect={onCellSelect}
        gridRef={gridRef}
        svgExportRef={svgExportRef}
        gridWidth={1.2}
        borderWidth={1.6}
        goop={goop}
        goopStrength={1}
        padding={Math.max(0, padding) / 100}
        hueShift={0}
        framePadding={0}
        hud={false}
        audioEngine={audioEngine}
        presetRows={presetRows}
      />
    </div>
  )
}
