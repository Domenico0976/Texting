// PreviewCanvas.tsx — the real canvas as a reusable preview, not a fake
// thumbnail. It mounts the same Quoin renderer as the editor with the same
// visual props and, when a GridOps snapshot is available, seeds the exact
// painted cells (so the preview shows the canvas "as it is / as it was last
// time"). Audio and preset rows are the live engine, so reactivity plays for
// real. Linked cells (React to → cells) draw an orange overlay, the same
// orange the canvas select uses.
//
// Built standalone on purpose: ProjectCard (Figma Organism) is a consumer,
// not part of this file. Use it in cards, hover previews, docks.
//
// Play modes:
//   autoplay  — start when this component mounts (hover previews)
//   hoverPlay — start on pointer enter, stop on leave (library cards)
//   playControl — show the play/pause button (disabled with a reason when
//   no audio is loaded, never a dead control)
import { useEffect, useRef, useState } from 'react'
import type { GridOps, GridSnapshot } from '../canvas/components/main'
import type { AudioEngine } from '../canvas/lib/audio'
import type { CellCoord } from '../canvas/lib/cell-group'
import type { PresetRow } from '../canvas/lib/preset-row'
import { CanvasStage, type CanvasLook, type GlyphId } from './CanvasStage'
import type { InspectorValues } from './Inspector'
import { Icon } from './Icon'

export type PreviewConfig = {
  columns: number
  rows: number
  glyph: GlyphId
  look: CanvasLook
  ink: string
  paper: string
  goop: number
  padding: number
  offsetX: number
  offsetY: number
  cellSize: number
  cellRotation: number
  cellOpacity: number
  cornerRadius: number
  innerRadius: number
  gridlines: boolean
  vignette: number
  lineOpacity: number
  resolutionScale: number
  invert: boolean
}

/** One mapping for editor + preview: the preview must never drift from the canvas. */
export function previewConfigFrom(values: InspectorValues, columns: number, rows: number, glyph: GlyphId): PreviewConfig {
  const span = Math.max(columns, rows)
  return {
    columns,
    rows,
    glyph,
    look: values.look === 'Custom' ? 'custom' : (values.look.toLowerCase() as CanvasLook),
    ink: values.ink,
    paper: values.paper,
    goop: values.goop,
    padding: values.padding,
    offsetX: Math.max(-1, Math.min(1, values.offsetX / span)),
    offsetY: Math.max(-1, Math.min(1, values.offsetY / span)),
    cellSize: 1 - values.scale,
    cellRotation: values.rotation,
    cellOpacity: values.opacity / 100,
    cornerRadius: values.cornerRadius,
    innerRadius: values.innerRadius,
    gridlines: values.gridlines,
    vignette: values.vignette / 100,
    lineOpacity: values.lineOpacity / 100,
    resolutionScale: values.resolutionScale / 100,
    invert: values.invert,
  }
}

export function PreviewCanvas({
  config,
  audioEngine = null,
  presetRows = [],
  cells = [],
  gridRef,
  height = 220,
  autoplay = false,
  hoverPlay = false,
  playControl = true,
  title = 'Canvas preview',
  className,
}: {
  config: PreviewConfig
  audioEngine?: AudioEngine | null
  presetRows?: PresetRow[]
  /** linked cells for the active React to group: orange overlay */
  cells?: readonly CellCoord[]
  /** real canvas grid: snapshotted on mount so the preview shows the same cells */
  gridRef?: { current: GridOps | null }
  height?: number | string
  autoplay?: boolean
  hoverPlay?: boolean
  playControl?: boolean
  title?: string
  className?: string
}) {
  const [seed, setSeed] = useState<GridSnapshot | null>(() => gridRef?.current?.snapshot() ?? null)
  useEffect(() => {
    setSeed(gridRef?.current?.snapshot() ?? null)
  }, [gridRef])
  // T185: the ink grid rect on the preview canvas, so the linked-cell overlay sits exactly on
  // the drawn quadrants (it used to cover the whole box with a fixed gap).
  const [layout, setLayout] = useState<{ left: number; top: number; width: number; height: number; cell: number } | null>(null)

  const canPlay = Boolean(audioEngine && audioEngine.sourceKind !== 'none')
  const startedRef = useRef(false)
  const [playing, setPlaying] = useState(() => Boolean(audioEngine?.isPlaying))

  const start = () => {
    if (!audioEngine || audioEngine.sourceKind === 'none') return
    if (!audioEngine.isPlaying) {
      audioEngine.play()
      startedRef.current = true
    }
    setPlaying(true)
  }
  const stop = () => {
    if (!audioEngine) return
    if (startedRef.current && audioEngine.isPlaying) audioEngine.pause()
    startedRef.current = false
    setPlaying(false)
  }

  // Mount autoplay is the hover-preview path: the component itself only
  // exists while hovered, so start immediately and undo only what we started.
  useEffect(() => {
    if (!autoplay) return
    start()
    return () => {
      if (startedRef.current && audioEngine?.isPlaying) audioEngine.pause()
      startedRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, audioEngine])

  const linked = new Set(cells.map((cell) => `${cell.x}:${cell.y}`))
  const { columns, rows } = config

  return (
    <div
      className={className ? `preview-canvas ${className}` : 'preview-canvas'}
      style={{ height }}
      role="group"
      aria-label={title}
      onPointerEnter={hoverPlay ? start : undefined}
      onPointerLeave={hoverPlay ? stop : undefined}
    >
      <div className="preview-canvas__stage">
        <CanvasStage
          readOnly
          gridSeed={seed}
          glyph={config.glyph}
          columns={columns}
          rows={rows}
          look={config.look}
          ink={config.ink}
          paper={config.paper}
          goop={config.goop}
          padding={config.padding}
          offsetX={config.offsetX}
          offsetY={config.offsetY}
          cellSize={config.cellSize}
          cellRotation={config.cellRotation}
          cellOpacity={config.cellOpacity}
          cornerRadius={config.cornerRadius}
          innerRadius={config.innerRadius}
          gridlines={config.gridlines}
          vignette={config.vignette}
          lineOpacity={config.lineOpacity}
          resolutionScale={config.resolutionScale}
          invert={config.invert}
          audioEngine={audioEngine}
          presetRows={presetRows}
          onGridLayout={setLayout}
        />
      </div>

      {cells.length ? (
        <div
          className="preview-canvas__cells"
          aria-hidden="true"
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            ...(layout
              ? { left: layout.left, top: layout.top, width: layout.width, height: layout.height, right: 'auto', bottom: 'auto', gap: 0, padding: 0 }
              : {}),
          }}
        >
          {Array.from({ length: columns * rows }, (_, index) => {
            const x = index % columns
            // the canvas counts rows from the bottom (y up); the CSS grid counts from the top
            const y = rows - 1 - Math.floor(index / columns)
            return linked.has(`${x}:${y}`) ? <span key={`${x}:${y}`} className="preview-canvas__linked" /> : <span key={`${x}:${y}`} />
          })}
        </div>
      ) : null}

      {playControl ? (
        <div className="preview-canvas__hud">
          <button
            type="button"
            className="preview-canvas__play"
            disabled={!canPlay}
            title={canPlay ? (playing ? 'Pause preview' : 'Play preview') : 'Load audio to preview reactivity'}
            aria-label={canPlay ? (playing ? 'Pause preview' : 'Play preview') : 'Load audio to preview reactivity'}
            onClick={() => {
              if (!canPlay) return
              if (audioEngine?.isPlaying) {
                stop()
              } else {
                start()
              }
            }}
          >
            <Icon name={playing ? 'pause' : 'play'} size={16} />
          </button>
          {cells.length ? (
            <span className="preview-canvas__chip">{cells.length} cells</span>
          ) : null}
          {!canPlay ? <span className="preview-canvas__note">No audio</span> : null}
        </div>
      ) : null}
    </div>
  )
}
