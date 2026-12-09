// EditorScreen.tsx — Editor shell wired to the V0 audio chain.
// The canvas receives the live AudioEngine + PresetRows; the ink modulation
// (cell.size, shape.goop, element.scale, dancing) runs inside Quoin on the frame
// loop. The dock edits the same rows. Space toggles transport.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Kbd, Text } from '../ui/atoms'
import { Button, IconButton } from '../ui/Button'
import { Segmented } from '../ui/Controls'
import { SearchField } from '../ui/Input'
import { NavRail } from '../ui/NavRail'
import { Inspector } from '../ui/Inspector'
import { Toolbar, type CellTool, type ToolId } from '../ui/Toolbar'
import { LayersPanel, type LayerCell } from '../ui/LayersPanel'
import { AudioDock } from '../ui/AudioDock'
import { CanvasStage, type GlyphId } from '../ui/CanvasStage'
import { CanvasCellPicker } from '../ui/CanvasCellPicker'
import { previewConfigFrom } from '../ui/PreviewCanvas'
import type { OpenCellPicker } from '../ui/ReactToPicker'
import { Icon } from '../ui/Icon'
import { useV0Audio } from '../audio/v0audio'
import { defaultPresetRows, makeShapePresetRow } from '../audio/presetRows'
import type { PresetRow } from '../canvas/lib/preset-row'
import { rowTargetKey } from '../canvas/lib/preset-row'
import type { CellAudioDebug, CellCoord } from '../canvas/lib/audio'
import { buildCellLive, buildInspectorLive, buildKnobFeed } from '../canvas/lib/modulated-feed'
import { cellGlobalsFromControls, CELL_PROPERTIES, type CellOverride, type CellPropertyName } from '../canvas/lib/cell-field'
import { applyCellPatch, canonicalCellProperty, resetCellGroup, type CellPropertyGroup } from '../canvas/lib/cell-inspector'
import { pruneOverrides } from '../canvas/lib/cell-overrides'
import { canAssignBinding, makeReactivityRow, removeBinding } from '../canvas/lib/reactivity-assign'
import type { PropertyPath } from '../canvas/lib/modulation'
import type { ElementRange } from '../canvas/lib/element-resample'
import type { InspectorValues } from '../ui/Inspector'
import type { GridOps } from '../canvas/components/main'

const DEFAULT_PANEL: InspectorValues = {
  // T164 base look: cells at full size (cell scale 0), square grid (padding 0), corners 0.5
  scale: 0, rotation: 0, opacity: 100, padding: 0,
  ink: '#202020', paper: '#E8E5E8', offsetX: 0, offsetY: 0,
  cornerRadius: 0.5, innerRadius: 1, goop: 0.35, invert: false,
  elementOffsetX: 0, elementOffsetY: 0, elementRotation: 0, elementScale: 1, elementOpacity: 100,
  goopProfile: 0.65,
  look: 'Paper', gridlines: true, vignette: 15, lineOpacity: 90,
  resolutionScale: 100,
}

/** T142: legal display range per knob path. The feed clamps the resolved value here. */
const KNOB_SPANS: Partial<Record<string, [number, number]>> = {
  // T160: the element ranges follow the live cap/exit; the feed must not cut them at 1 / ±180.
  'element.offsetX': [-12, 12],
  'element.offsetY': [-12, 12],
  'element.rotation': [0, 360],
  'element.scale': [0, 3],
  'element.opacity': [0, 1],
  'shape.goop': [0, 1],
  'shape.padding': [0, 0.3],
  'shape.cornerRadius': [0, 1],
  'shape.innerRadius': [0, 0.5],
  'shape.goopProfile': [0, 1],
}

type CellPickRequest = {
  initial: CellCoord[]
  title: string
  onConfirm: (cells: CellCoord[]) => void
  onCancel: () => void
}

export function EditorScreen() {
  const [tool, setTool] = useState<ToolId>('select')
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
  // T162: the selection is a cluster; cell edits are a draft until Confirm.
  const [selCells, setSelCells] = useState<CellCoord[]>([])
  const [cellDraft, setCellDraft] = useState<ReadonlyMap<number, CellOverride> | null>(null)
  // T166: inside cell mode the toolbar picks between selecting and drawing cells.
  const [cellTool, setCellTool] = useState<CellTool>('select')
  // T168: the layers panel lists altered cells by stable id; the meta names them and maps them back
  // to their coordinate (the id alone does not carry a position).
  const [cellMeta, setCellMeta] = useState<ReadonlyMap<number, CellCoord>>(() => new Map())
  const [cellNames, setCellNames] = useState<ReadonlyMap<number, string>>(() => new Map())
  // T177: cells focused from a layer row or an audio preset row (hover), highlighted on the canvas.
  const [focusCells, setFocusCells] = useState<CellCoord[] | null>(null)
  // T173: the ink grid rect on the canvas (CSS px), so overlays line up with the drawn cells.
  const [gridLayout, setGridLayout] = useState<{ left: number; top: number; width: number; height: number; cell: number } | null>(null)
  // last identity id seen per selected cell: 1 -> 0 means the cell lost its ink (erased)
  const lastSelIds = useRef(new Map<string, number>())
  const [cellPick, setCellPick] = useState<CellPickRequest | null>(null)
  const gridRef = useRef<GridOps | null>(null)
  // T162: Fill / Clear / Invert travel as a one-shot prop into the canvas frame, not through the ref.
  const [gridAction, setGridAction] = useState<{ id: number; action: 'fill' | 'clear' | 'invert' } | null>(null)
  const gridActionId = useRef(0)
  const runGridAction = (action: 'fill' | 'clear' | 'invert') =>
    setGridAction({ id: ++gridActionId.current, action })
  const svgRef = useRef<(() => Promise<string>) | null>(null)
  // T149: the Cells rows edit a sparse override per stable id; the canvas resolves base + audio.
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [cellOverrides, setCellOverrides] = useState<ReadonlyMap<number, CellOverride>>(() => new Map())
  // T143: a diamond click asks the dock to open the binding's source panel.
  const [reactivityFocus, setReactivityFocus] = useState<{ rowId: string; nonce: number } | null>(null)
  // T158: the live element ranges (pan per axis from the shape's exit, scale cap), pushed by the canvas
  const [elementRange, setElementRange] = useState<ElementRange | null>(null)
  // T151: the CPU/GPU parity harness needs the probe hooks; they stay off unless the URL asks for them.
  const fieldProbe = import.meta.env.DEV && new URLSearchParams(window.location.search).has('fieldProbe')
  const [glyph, setGlyph] = useState<GlyphId>('heart')
  const [panelValues, setPanelValues] = useState<InspectorValues>({ ...DEFAULT_PANEL })
  const patchPanel = (patch: Partial<InspectorValues>) =>
    setPanelValues((prev) => ({ ...prev, ...patch }))
  const previewConfig = useMemo(() => previewConfigFrom(panelValues, columns, rows, glyph), [panelValues, columns, rows, glyph])
  // Cell picking runs on the real canvas: ReactTo hides its float and this
  // request frames the canvas; confirm/cancel restore the panel.
  const openCellPicker: OpenCellPicker = (initial, title, onConfirm, onCancel) =>
    setCellPick({ initial: [...initial], title, onConfirm, onCancel })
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
  // T142: one feed for the shape panel. Bases are the panel's own values, spans are the legal
  // range of each path; the engine only supplies the delta.
  const knobBases = useMemo(() => ({
    'element.offsetX': panelValues.elementOffsetX,
    'element.offsetY': panelValues.elementOffsetY,
    'element.rotation': panelValues.elementRotation,
    'element.scale': panelValues.elementScale,
    'element.opacity': panelValues.elementOpacity / 100,
    'shape.goop': panelValues.goop,
    'shape.padding': panelValues.padding / 100,
    'shape.cornerRadius': panelValues.cornerRadius,
    'shape.innerRadius': panelValues.innerRadius * 0.5,
    'shape.goopProfile': panelValues.goopProfile,
  }), [panelValues])
  const knobFeed = useMemo(() => buildKnobFeed({
    rows: presetRows.map((row) => ({
      target: rowTargetKey(row) ?? '',
      scope: row.scope,
      cells: row.cells,
      enabled: row.enabled,
    })),
    // D2: stopped means base, not the last frame. The engine stops emitting on pause, so the
    // stale frame must not keep the field alive.
    readings: audio.playing ? audioDebug?.modulations : undefined,
    bases: knobBases,
    spans: KNOB_SPANS,
    selection: selCells,
  }), [presetRows, audioDebug, audio.playing, knobBases, selCells])
  const cellGlobals = useMemo(() => cellGlobalsFromControls({
    // Same conversions CanvasStage applies to the canvas props.
    size: 1 - panelValues.scale,
    rotation: panelValues.rotation,
    opacity: panelValues.opacity / 100,
    cornerRadius: panelValues.cornerRadius,
    padding: panelValues.padding / 100,
    innerRadius: panelValues.innerRadius,
    goop: panelValues.goop,
  }), [panelValues])
  // Per-cell live deltas: `coord|target`, already summed by the engine feed.
  const cellLive = useMemo(
    () => buildCellLive(audio.playing ? audioDebug?.modulations : undefined),
    [audioDebug, audio.playing],
  )
  // The diamond on a Cells row means a Cells row covers the current selection (it survives silence).
  const cellAssigned = useMemo(() => {
    const out: Record<string, boolean> = {}
    const keys = new Set(selCells.map((c) => `${c.x}:${c.y}`))
    for (const row of presetRows) {
      if (!row.enabled || row.scope !== 'cells') continue
      const target = rowTargetKey(row)
      const canonical = target ? canonicalCellProperty(target) : null
      if (!canonical) continue
      if (keys.size && !row.cells.some((c) => keys.has(`${c.x}:${c.y}`))) continue
      out[CELL_PROPERTIES[canonical].target] = true
    }
    return out
  }, [presetRows, selCells])
  // T162: cell edits are a draft. The canvas previews the draft; Confirm commits it to the shape,
  // Cancel throws it away and returns to the base select mode.
  const previewOverrides = cellDraft ?? cellOverrides
  const onCellPatch = (property: CellPropertyName, value: number) => {
    if (!selectedIds.length || !cellDraft) return
    setCellDraft(applyCellPatch(cellDraft, selectedIds, { [property]: value }))
  }
  const onCellReset = (group: CellPropertyGroup) => {
    if (!selectedIds.length || !cellDraft) return
    setCellDraft(resetCellGroup(cellDraft, selectedIds, group))
  }
  const onCellMotion = (axis: 'offsetX' | 'offsetY', value: number) => {
    if (!selectedIds.length || !cellDraft) return
    setCellDraft(applyCellPatch(cellDraft, selectedIds, { [axis]: value } as CellOverride))
  }
  const onPruneCellOverrides = (entries: Array<{ id: number; x: number; y: number }>) => {
    const alive = entries.map((entry) => entry.id)
    const aliveSet = new Set(alive)
    setCellOverrides((prev) => pruneOverrides(prev, alive))
    setCellDraft((prev) => (prev ? pruneOverrides(prev, alive) : prev))
    // T168: the canvas is the source of the id -> coordinate registry behind the layers panel.
    setCellMeta(new Map(entries.map((entry) => [entry.id, { x: entry.x, y: entry.y }])))
    setCellNames((prev) => new Map([...prev].filter(([id]) => aliveSet.has(id))))
  }
  // T168: the layers section of the scene: one row per altered cell, in grid order. The name is a
  // UI label only (it never changes the shape's own properties).
  const alteredCells = useMemo<LayerCell[]>(() => {
    const selectedKeys = new Set(selCells.map((c) => `${c.x}:${c.y}`))
    const out: LayerCell[] = []
    for (const id of previewOverrides.keys()) {
      const meta = cellMeta.get(id)
      if (!meta) continue
      out.push({
        id, x: meta.x, y: meta.y,
        name: cellNames.get(id) ?? `Cell ${meta.x + 1}·${meta.y + 1}`,
        selected: selectedKeys.has(`${meta.x}:${meta.y}`),
      })
    }
    return out.sort((a, b) => a.y - b.y || a.x - b.x)
  }, [previewOverrides, cellMeta, cellNames, selCells])
  const renameCell = (id: number, name: string) =>
    setCellNames((prev) => new Map(prev).set(id, name))
  // T170: the layer names by coordinate, so the audio presets can show them too.
  const cellNamesAt = useMemo(() => {
    const out: Record<string, string> = {}
    for (const [id, meta] of cellMeta) {
      const name = cellNames.get(id)
      if (name) out[`${meta.x}:${meta.y}`] = name
    }
    return out
  }, [cellMeta, cellNames])
  const focusCell = (cell: LayerCell) => {
    setSelCells([{ x: cell.x, y: cell.y }])
    setCellTool('select')
  }
  const toggleSelCell = (cell: CellCoord) =>
    setSelCells((prev) => prev.some((c) => c.x === cell.x && c.y === cell.y)
      ? prev.filter((c) => !(c.x === cell.x && c.y === cell.y))
      : [...prev, cell])
  const addSelCell = (cell: CellCoord) =>
    setSelCells((prev) => (prev.some((c) => c.x === cell.x && c.y === cell.y) ? prev : [...prev, cell]))
  const confirmCellDraft = () => {
    if (cellDraft) setCellOverrides(cellDraft)
    setCellDraft(null)
    setSelCells([])
  }
  const cancelCellDraft = () => {
    setCellDraft(null)
    setSelCells([])
  }
  // cell mode follows the selection: entering opens the draft, leaving COMMITS it. A deselect
  // never loses edits silently (T190): Cancel is the only way to throw them away.
  const cellDraftRef = useRef(cellDraft)
  cellDraftRef.current = cellDraft
  useEffect(() => {
    if (selCells.length > 0) {
      setCellDraft((prev) => prev ?? new Map(cellOverrides))
      return
    }
    const draft = cellDraftRef.current
    if (!draft) return
    setCellOverrides(draft)
    setCellDraft(null)
  }, [selCells, cellOverrides])
  // Enter confirms the draft (the Inspector footer says so), Escape cancels
  useEffect(() => {
    if (!cellDraft) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'Enter') { e.preventDefault(); confirmCellDraft() }
      else if (e.key === 'Escape') { e.preventDefault(); cancelCellDraft() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellDraft])
  // T143: the inspector's reactivity menu owns the binding lifecycle; the dock stays the editor of
  // sources. Assign opens the new binding's reactivity panel immediately.
  const openReactivity = (rowId: string) => {
    setDockOpen(true)
    setReactivityFocus((prev) => ({ rowId, nonce: (prev?.nonce ?? 0) + 1 }))
  }
  const assignReactivity = (
    target: PropertyPath, base: number, max: number, scope: 'shape' | 'cells', label: string,
  ) => {
    if (!canAssignBinding(presetRows, target, scope)) return
    const row = makeReactivityRow({
      target, base, max, scope,
      // T167: a binding assigned from a multi-cell selection covers every selected cell.
      cells: scope === 'cells' ? selCells : [],
      label,
    })
    setPresetRows((prev) => [...prev, row])
    openReactivity(row.id)
  }
  const removeReactivity = (target: PropertyPath, scope: 'shape' | 'cells') =>
    setPresetRows((prev) => removeBinding(prev, target, scope))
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

        <aside className="sidebar" aria-label="Layers">
          <div className="sidebar__head">
            <Text variant="subtitle" className="flex-1">
              Layers
            </Text>
            <IconButton icon="panel-left" label="Toggle sidebar" />
            <IconButton icon="more-horizontal" label="Scene actions" />
          </div>
          <SearchField placeholder="Search" kbd="⌘K" />
          <LayersPanel
            gridVisible={panelValues.gridlines}
            onGridVisible={(visible) => patchPanel({ gridlines: visible })}
            cells={alteredCells}
            audioTargets={presetRows.length}
            onHover={(cell) => setFocusCells(cell ? [{ x: cell.x, y: cell.y }] : null)}
            onSelect={focusCell}
            onRename={renameCell}
            onExitCellMode={() => setSelCells([])}
          />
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
                padding={panelValues.padding}
                offsetX={Math.max(-1, Math.min(1, panelValues.offsetX / Math.max(columns, rows)))}
                offsetY={Math.max(-1, Math.min(1, panelValues.offsetY / Math.max(columns, rows)))}
                cellSize={1 - panelValues.scale}
                cellRotation={panelValues.rotation}
                cellOpacity={panelValues.opacity / 100}
                elementOffsetX={panelValues.elementOffsetX}
                elementOffsetY={panelValues.elementOffsetY}
                elementRotation={panelValues.elementRotation}
                elementScale={panelValues.elementScale}
                elementOpacity={panelValues.elementOpacity / 100}
                cornerRadius={panelValues.cornerRadius}
                innerRadius={panelValues.innerRadius}
                goop={panelValues.goop}
                goopProfile={panelValues.goopProfile}
                invert={panelValues.invert}
                ink={panelValues.ink}
                paper={panelValues.paper}
                look={panelValues.look === 'Custom' ? 'custom' : (panelValues.look.toLowerCase() as 'paper' | 'night' | 'blueprint' | 'riso' | 'mint')}
                gridlines={panelValues.gridlines}
                vignette={panelValues.vignette / 100}
                lineOpacity={panelValues.lineOpacity / 100}
                resolutionScale={panelValues.resolutionScale / 100}
                onAudioDebug={onAudioDebug}
                onCellSelect={(cell) => { if (cell) addSelCell(cell); else setSelCells([]) }}
                onCellToggle={toggleSelCell}
                cellMode={cellDraft !== null}
                cellTool={cellTool}
                focusCells={focusCells ?? undefined}
                onGridLayout={setGridLayout}
                onElementRange={setElementRange}
                gridRef={gridRef}
                gridAction={gridAction}
                svgExportRef={svgRef}
                fieldProbe={fieldProbe}
                selectedCells={selCells}
                cellOverrides={previewOverrides}
                onSelectedCellIds={(ids) => {
                  setSelectedIds(ids)
                  // a selected cell that was erased leaves the cluster (back to base mode); an
                  // empty selected cell has id 0 from the start and stays
                  setSelCells((prev) => {
                    const old = prev.map((c) => lastSelIds.current.get(`${c.x}:${c.y}`) ?? 0)
                    prev.forEach((c, i) => lastSelIds.current.set(`${c.x}:${c.y}`, ids[i] ?? 0))
                    const next = prev.filter((_, i) => !((old[i] ?? 0) > 0 && (ids[i] ?? 0) === 0))
                    return next.length === prev.length ? prev : next
                  })
                }}
                onPruneCellOverrides={onPruneCellOverrides}
              />
              {cellPick ? (
                <CanvasCellPicker
                  columns={columns}
                  rows={rows}
                  initial={cellPick.initial}
                  title={cellPick.title}
                  layout={gridLayout}
                  onConfirm={(cells) => {
                    const confirm = cellPick.onConfirm
                    setCellPick(null)
                    confirm(cells)
                  }}
                  onCancel={() => {
                    const cancel = cellPick.onCancel
                    setCellPick(null)
                    cancel()
                  }}
                />
              ) : null}
            </div>
            {!cellPick ? (
              <>
                <div className="canvas-toolbar">
                  <Toolbar
                    tool={tool}
                    cellMode={cellDraft !== null}
                    cellTool={cellTool}
                    onSelect={setTool}
                    onCellTool={setCellTool}
                    onConfirm={confirmCellDraft}
                    onCancel={cancelCellDraft}
                  />
                </div>
                <div className="canvas-zoom">
                  <Text variant="caption">100%</Text>
                  <IconButton icon="minus" label="Zoom out" />
                  <IconButton icon="plus" label="Zoom in" />
                </div>
              </>
            ) : null}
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
          live={live}
          feed={knobFeed}
          elementRange={elementRange}
          values={panelValues}
          onValues={patchPanel}
          glyph={glyph}
          onGlyph={(id) => setGlyph(id as GlyphId)}
          selectionLabel={
            selCells.length > 1
              ? `${selCells.length} cells`
              : selCells.length === 1
                ? alteredCells.find((c) => c.x === selCells[0].x && c.y === selCells[0].y)?.name ?? `Cell ${selCells[0].x + 1}·${selCells[0].y + 1}`
                : 'No selection'
          }
          onFill={() => runGridAction('fill')}
          onClear={() => runGridAction('clear')}
          onInvert={() => runGridAction('invert')}
          cellGlobals={cellGlobals}
          cellOverrides={previewOverrides}
          selectedIds={selectedIds}
          selectedCells={selCells}
          cellLive={cellLive}
          cellAssigned={cellAssigned}
          onCellPatch={onCellPatch}
          onCellReset={onCellReset}
          onCellMotion={onCellMotion}
          bindings={presetRows}
          onAssignReactivity={assignReactivity}
          onRemoveReactivity={removeReactivity}
          onOpenReactivity={openReactivity}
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
        onPickCanvas={openCellPicker}
        previewConfig={previewConfig}
        previewGridRef={gridRef}
        focusBinding={reactivityFocus}
        cellNames={cellNamesAt}
        onHoverCells={setFocusCells}
      />
    </div>
  )
}
