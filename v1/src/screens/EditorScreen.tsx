// EditorScreen.tsx — Editor shell wired to the V0 audio chain.
// The canvas receives the live AudioEngine + PresetRows; the ink modulation
// (cell.size, shape.goop, shape.size, dancing) runs inside Quoin on the frame
// loop. The dock edits the same rows. Space toggles transport.
import { useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '../lib/cn'
import { Badge, Divider, Kbd, Text } from '../ui/atoms'
import { Button, IconButton } from '../ui/Button'
import { Segmented } from '../ui/Controls'
import { SearchField } from '../ui/Input'
import { MiniThumb } from '../ui/Rows'
import { NavRail } from '../ui/NavRail'
import { Inspector } from '../ui/Inspector'
import { Toolbar, type ToolId } from '../ui/Toolbar'
import { AudioDock } from '../ui/AudioDock'
import { CanvasStage, type GlyphId } from '../ui/CanvasStage'
import { Icon } from '../ui/Icon'
import { useV0Audio } from '../audio/v0audio'
import { defaultPresetRows, makeShapePresetRow } from '../audio/presetRows'
import type { PresetRow } from '../canvas/lib/preset-row'
import type { CellAudioDebug, CellCoord } from '../canvas/lib/audio'
import { buildInspectorLive } from '../canvas/lib/modulated-feed'
import type { InspectorValues } from '../ui/Inspector'
import type { GridOps } from '../canvas/components/main'

const DEFAULT_PANEL: InspectorValues = {
  scale: 0.4, rotation: 0, opacity: 100, padding: 12,
  ink: '#202020', paper: '#E8E5E8', offsetX: 0, offsetY: 0,
  cornerRadius: 1, innerRadius: 1, goop: 0.35, invert: false,
  look: 'Paper', gridlines: true, vignette: 15, lineOpacity: 90,
  resolutionScale: 100,
}

const PRESETS = [
  { name: 'Reference', seed: 3, glyph: 'reference' as const },
  { name: 'Heart', seed: 2, glyph: 'heart' as const },
  { name: 'Arrow', seed: 1, glyph: 'arrow' as const },
]

export function EditorScreen() {
  const [tool, setTool] = useState<ToolId>('draw')
  const [mode, setMode] = useState('Design')
  const [columns, setColumns] = useState(5)
  const [rows, setRows] = useState(5)
  const [dockOpen, setDockOpen] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [brushSize, setBrushSize] = useState(2)
  const [strokeSmooth, setStrokeSmooth] = useState(0)
  const [strokeMode, setStrokeMode] = useState<'freehand' | 'dots'>('freehand')
  const [hoverStrength, setHoverStrength] = useState(1)
  const [flashStrength, setFlashStrength] = useState(0.6)
  const [shiftErase, setShiftErase] = useState(true)
  const [selCell, setSelCell] = useState<CellCoord | null>(null)
  const gridRef = useRef<GridOps | null>(null)
  const svgRef = useRef<(() => Promise<string>) | null>(null)
  const [glyph, setGlyph] = useState<GlyphId>('heart')
  const [panelValues, setPanelValues] = useState<InspectorValues>({ ...DEFAULT_PANEL })
  const patchPanel = (patch: Partial<InspectorValues>) =>
    setPanelValues((prev) => ({ ...prev, ...patch }))
  const [presetRows, setPresetRows] = useState<PresetRow[]>(() => defaultPresetRows())
  const [audioDebug, setAudioDebug] = useState<CellAudioDebug | null>(null)
  const audio = useV0Audio()
  // Engine debug lands at ~10Hz: keep the frame only when a rounded
  // modulation changes, so the shell does not re-render on identical data.
  const onAudioDebug = (debug: CellAudioDebug) => {
    setAudioDebug((prev) => {
      const key = (mods: CellAudioDebug['modulations']) =>
        mods.map((m) => `${m.target}:${m.applied ? 1 : 0}:${Math.round(m.delta * 1000)}`).join('|')
      return key(prev?.modulations ?? []) === key(debug.modulations) ? prev : debug
    })
  }
  const live = useMemo(() => buildInspectorLive(audioDebug?.modulations), [audioDebug])
  const toggleRef = useRef(audio.toggle)
  toggleRef.current = audio.toggle

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (event.code === 'Space') {
        event.preventDefault()
        toggleRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="screen">
      <div className="screen__body">
        <NavRail view="compact" active="editor" />

        <aside className="sidebar" aria-label="Scene">
          <div className="sidebar__head">
            <Text variant="subtitle" className="flex-1">
              Scene
            </Text>
            <IconButton icon="panel-left" label="Toggle sidebar" />
            <IconButton icon="more-horizontal" label="Scene actions" />
          </div>
          <SearchField placeholder="Search" kbd="⌘K" />
          <div className="flex flex-col gap-[2px]">
            <div className="flex items-center justify-between px-1.5">
              <Text variant="label" tone="muted">
                Scene
              </Text>
              <Badge>12</Badge>
            </div>
            <button type="button" className="tree-row tree-row--active">
              <Icon name="layers" size={16} />
              <Text className="flex-1 text-left">Grid</Text>
            </button>
            <button type="button" className="tree-row tree-row--child">
              <Icon name="grid-3x3" size={16} />
              <Text className="flex-1 text-left">Cells</Text>
              <Text variant="caption" tone="muted">
                12
              </Text>
            </button>
            <button type="button" className="tree-row tree-row--child">
              <Icon name="grid-3x3" size={16} />
              <Text className="flex-1 text-left">Cell 3x5</Text>
            </button>
            <button type="button" className="tree-row tree-row--child">
              <Icon name="volume-2" size={16} />
              <Text className="flex-1 text-left">Audio targets</Text>
              <Text variant="caption" tone="muted">
                {presetRows.length}
              </Text>
            </button>
          </div>
          <Divider />
          <div className="flex items-center justify-between px-1.5">
            <Text variant="label" tone="muted">
              Glyph presets
            </Text>
            <IconButton icon="plus" label="New preset" />
          </div>
          <div className="flex flex-col gap-[2px]">
            {PRESETS.map((preset) => {
              const active = preset.glyph === glyph
              return (
                <button
                  key={preset.name}
                  type="button"
                  className={cn('tree-row', active && 'tree-row--active')}
                  aria-pressed={active}
                  onClick={() => setGlyph(preset.glyph)}
                >
                  <MiniThumb seed={preset.seed} size={20} />
                  <Text className="flex-1 text-left">{preset.name}</Text>
                </button>
              )
            })}
          </div>
          <div className="rail__spacer" />
          <div className="sidebar__foot">
            <Button full iconLeft={<Icon name="download" size={16} />}>
              Save project
            </Button>
            <IconButton icon="image" label="Export" />
          </div>
        </aside>

        <main className="editor-main">
          <header className="editor-head">
            <Text variant="caption" tone="muted">
              Fragment /
            </Text>
            <Text variant="subtitle">Untitled grid</Text>
            <div className="ml-auto flex items-center gap-2">
              <Segmented value={mode} options={['Design', 'Animate']} onChange={setMode} label="Mode" />
              <IconButton icon="undo-2" label="Undo" />
              <IconButton icon="redo-2" label="Redo" />
              <Kbd>⌘K</Kbd>
            </div>
          </header>
          <div className="editor-canvas">
            <div className="canvas-fit">
              <CanvasStage
                tool={tool}
                glyph={glyph}
                columns={columns}
                rows={rows}
                audioEngine={audio.engine}
                presetRows={presetRows}
                brushSize={brushSize}
                strokeSmooth={strokeSmooth}
                strokeMode={strokeMode}
                hover={hoverStrength}
                flash={flashStrength}
                shiftErase={shiftErase}
                padding={panelValues.padding}
                offsetX={Math.max(-1, Math.min(1, panelValues.offsetX / Math.max(columns, rows)))}
                offsetY={Math.max(-1, Math.min(1, panelValues.offsetY / Math.max(columns, rows)))}
                cellSize={1 - panelValues.scale}
                cellRotation={panelValues.rotation}
                cellOpacity={panelValues.opacity / 100}
                cornerRadius={panelValues.cornerRadius}
                innerRadius={panelValues.innerRadius}
                goop={panelValues.goop}
                invert={panelValues.invert}
                ink={panelValues.ink}
                paper={panelValues.paper}
                look={panelValues.look === 'Custom' ? 'custom' : (panelValues.look.toLowerCase() as 'paper' | 'night' | 'blueprint' | 'riso' | 'mint')}
                gridlines={panelValues.gridlines}
                vignette={panelValues.vignette / 100}
                lineOpacity={panelValues.lineOpacity / 100}
                resolutionScale={panelValues.resolutionScale / 100}
                onAudioDebug={onAudioDebug}
                onCellSelect={setSelCell}
                gridRef={gridRef}
                svgExportRef={svgRef}
              />
            </div>
            <div className="canvas-toolbar">
              <Toolbar tool={tool} expanded onSelect={setTool} />
            </div>
            <div className="canvas-zoom">
              <Text variant="caption">100%</Text>
              <IconButton icon="minus" label="Zoom out" />
              <IconButton icon="plus" label="Zoom in" />
            </div>
          </div>
        </main>

        <Inspector
          height="100%"
          columns={columns}
          rows={rows}
          canvasTool={tool}
          brushSize={brushSize}
          onBrushSize={setBrushSize}
          strokeSmooth={strokeSmooth}
          onStrokeSmooth={setStrokeSmooth}
          strokeMode={strokeMode}
          onStrokeMode={setStrokeMode}
          hoverStrength={hoverStrength}
          onHoverStrength={setHoverStrength}
          flashStrength={flashStrength}
          onFlashStrength={setFlashStrength}
          shiftErase={shiftErase}
          onShiftErase={setShiftErase}
          live={live}
          values={panelValues}
          onValues={patchPanel}
          glyph={glyph}
          onGlyph={(id) => setGlyph(id as GlyphId)}
          selectionLabel={selCell ? `Cell ${selCell.x + 1}·${selCell.y + 1}` : 'No selection'}
          onPickCells={() => setTool('select')}
          onFill={() => gridRef.current?.fill(1)}
          onClear={() => gridRef.current?.fill(0)}
          onInvert={() => gridRef.current?.invert()}
          onExportSvg={async () => {
            const fn = svgRef.current
            return fn ? fn() : null
          }}
          onColumns={setColumns}
          onRows={setRows}
        />
      </div>
      <AudioDock
        expanded={dockOpen}
        onToggle={() => setDockOpen((value) => !value)}
        audio={audio}
        rows={presetRows}
        onRows={setPresetRows}
        onAdd={() => setPresetRows((prev) => [...prev, makeShapePresetRow()])}
        zoom={zoom}
        onZoom={setZoom}
      />
    </div>
  )
}
