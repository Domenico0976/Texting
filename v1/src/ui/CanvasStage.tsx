// CanvasStage.tsx — V1 canvas host. The ink modulation lives inside Quoin
// (`../canvas/components/main`): `audioEngine.update` runs on the frame loop,
// `presetRows` compile through `preset-runtime` into cell/shape deltas. This
// wrapper only passes base visual props plus the live engine and rows. It
// never CSS-transforms the canvas: the V0 kinetic grid redistributes
// quadrants, it does not scale the whole grid.
import Quoin, { type CellIdentityEntry, type FieldDebugSnapshot, type GridOps, type GridSnapshot } from '../canvas/components/main'
import type { AudioEngine, CellAudioDebug, CellCoord } from '../canvas/lib/audio'
import type { CellOverride } from '../canvas/lib/cell-field'
import type { CornerValues } from '../canvas/lib/corner-radius.ts'
import type { DancingParams } from '../canvas/lib/modulation'
import type { ElementRange } from '../canvas/lib/element-resample'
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
  goopProfile = 0.65,
  padding = 0,
  brushSize = 1,
  offsetX = 0,
  offsetY = 0,
  cellSize = 1,
  cellRotation = 0,
  cellOpacity = 1,
  cornerFactors,
  dancing,
  elementOffsetX = 0,
  elementOffsetY = 0,
  elementRotation = 0,
  elementScale = 1,
  elementOpacity = 1,
  animationPreset = 'smooth',
  cornerRadius = 0.5,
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
  readOnly = false,
  gridSeed = null,
  onAudioDebug,
  onCellSelect,
  onCellToggle,
  onElementRange,
  gridAction,
  gridRef,
  svgExportRef,
  fieldProbe = false,
  onFieldDebug,
  selectedCells,
  cellOverrides,
  onSelectedCellIds,
  onPruneCellOverrides,
  cellMode,
  cellTool,
  focusCells,
  onGridLayout,
}: {
  tool?: ToolId
  glyph?: GlyphId
  columns?: number
  rows?: number
  audioEngine?: AudioEngine | null
  presetRows?: PresetRow[]
  goop?: number
  /** T159: the goop surface is Force (`goop`) + Profile (`goopProfile`); the rest is internal. */
  goopProfile?: number
  padding?: number
  brushSize?: number
  /** whole-grid pan, viewport fraction (cells / grid span) */
  offsetX?: number
  offsetY?: number
  /** per-cell base: size 0..1.6, rotation degrees, opacity 0..1 */
  cellSize?: number
  cellRotation?: number
  cellOpacity?: number
  /** T200: per-corner factors of the cell roundness (TL TR BR BL) */
  cornerFactors?: CornerValues
  /** T205: base trims of the dancing effect (scatter, speed) */
  dancing?: Partial<DancingParams> | null
  /** T152: element-layer base (offset in cells, rotation degrees, scale ratio, opacity 0..1) */
  elementOffsetX?: number
  elementOffsetY?: number
  elementRotation?: number
  elementScale?: number
  elementOpacity?: number
  /** S7: animation preset id shared by manual edits and reactivity */
  animationPreset?: string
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
  /** preview clones: no pointer tools, no hover stamp, no engine debug feed */
  readOnly?: boolean
  /** initial cells for a preview clone */
  gridSeed?: GridSnapshot | null
  onAudioDebug?: (debug: CellAudioDebug) => void
  onCellSelect?: (cell: CellCoord | null) => void
  /** T162: ctrl+click toggles a cell in the selection cluster */
  onCellToggle?: (cell: CellCoord) => void
  /** T158: the live element ranges (pan per axis, scale cap) */
  onElementRange?: (range: ElementRange) => void
  gridRef?: { current: GridOps | null }
  /** T162: one-shot Fill / Clear / Invert from the inspector */
  gridAction?: { id: number; action: 'fill' | 'clear' | 'invert' } | null
  svgExportRef?: { current: (() => Promise<string>) | null }
  /** T151 harness: expose the GPU field probe (`__shapeFieldProbeRect`) and the CPU snapshot */
  fieldProbe?: boolean
  onFieldDebug?: (debug: FieldDebugSnapshot) => void
  /** T149: the picked cells and their stable ids drive the per-cell override rows. */
  selectedCells?: CellCoord[]
  cellOverrides?: ReadonlyMap<number, CellOverride>
  onSelectedCellIds?: (ids: number[]) => void
  onPruneCellOverrides?: (cells: CellIdentityEntry[]) => void
  /** T166: blocking cell-selection mode and its tool (select or cells) */
  cellMode?: boolean
  cellTool?: 'select' | 'cells'
  /** T168: cells focused from the layers panel */
  focusCells?: CellCoord[]
  /** T173: the ink grid rectangle on the host, in CSS px */
  onGridLayout?: (layout: { left: number; top: number; width: number; height: number; cell: number }) => void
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
        tool={readOnly ? 'off' : tool}
        brushSize={Math.max(1, Math.round(brushSize))}
        offsetX={offsetX}
        offsetY={offsetY}
        cellSize={cellSize}
        cellRotation={cellRotation}
        cellOpacity={cellOpacity}
        cornerFactors={cornerFactors}
        dancing={dancing}
        elementOffsetX={elementOffsetX}
        elementOffsetY={elementOffsetY}
        elementRotation={elementRotation}
        elementScale={elementScale}
        elementOpacity={elementOpacity}
        animationPreset={animationPreset}
        cornerRadius={cornerRadius}
        innerRadius={innerRadius}
        gridlines={gridlines}
        vignette={vignette}
        lineOpacity={lineOpacity}
        resolutionScale={resolutionScale}
        invert={invert}
        shiftErase={shiftErase}
        hover={readOnly ? 0 : hover}
        hoverColor={hoverColor}
        paintFlash={readOnly ? 0 : flash}
        strokeSmooth={strokeSmooth}
        strokeMode={strokeMode}
        gridSeed={gridSeed}
        onAudioDebug={onAudioDebug}
        onCellSelect={onCellSelect}
        onCellToggle={onCellToggle}
        onElementRange={onElementRange}
        gridRef={gridRef}
        gridAction={gridAction}
        svgExportRef={svgExportRef}
        fieldProbe={fieldProbe}
        onFieldDebug={onFieldDebug}
        selectedCells={selectedCells}
        cellOverrides={cellOverrides}
        onSelectedCellIds={onSelectedCellIds}
        onPruneCellOverrides={onPruneCellOverrides}
        cellMode={cellMode}
        cellTool={cellTool}
        focusCells={focusCells}
        onGridLayout={onGridLayout}
        gridWidth={1.2}
        borderWidth={1.6}
        goop={goop}
        goopProfile={goopProfile}
        padding={Math.max(0, padding) / 100}
        hueShift={0}
        // T175: a 6% frame margin gives the shadow/glow room to spill; at 0 the canvas edge cut it.
        framePadding={6}
        hud={false}
        audioEngine={audioEngine}
        presetRows={presetRows}
      />
    </div>
  )
}
