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
import { LayersPanel, type LayerAudioTarget, type LayerCell } from '../ui/LayersPanel'
import { AudioDock } from '../ui/AudioDock'
import { CanvasStage, type GlyphId } from '../ui/CanvasStage'
import { CanvasCellPicker } from '../ui/CanvasCellPicker'
import { previewConfigFrom } from '../ui/PreviewCanvas'
import type { OpenCellPicker } from '../ui/ReactToPicker'
import { Icon } from '../ui/Icon'
import { useV0Audio } from '../audio/v0audio'
import { defaultPresetRows, makeShapePresetRow } from '../audio/presetRows'
import type { PresetRow } from '../canvas/lib/preset-row'
import { rowTargetKey, shiftRangeOrigin } from '../canvas/lib/preset-row'
import type { CellAudioDebug, CellCoord } from '../canvas/lib/audio'
import { buildCellLive, buildInspectorLive, buildKnobFeed } from '../canvas/lib/modulated-feed'
import { cellGlobalsFromControls, CELL_PROPERTIES, canonicalCellProperty, type CellOverride, type CellPropertyName } from '../canvas/lib/cell-field'
import { applyCellPatch, resetCellGroup, type CellPropertyGroup } from '../canvas/lib/cell-inspector'
import { pruneOverrides } from '../canvas/lib/cell-overrides'
import { PRESET_COPY } from '../canvas/lib/preset-copy'
import { canAssignBinding, forkBinding, freeCellsFor, makeReactivityRow, removeBinding } from '../canvas/lib/reactivity-assign'
import {
  applyReactivityAction, reactivityActions, selectionOwnership, type ReactivityAction,
} from '../canvas/lib/cell-reactivity'
import type { PropertyPath } from '../canvas/lib/modulation'
import type { DancingParams } from '../canvas/lib/modulation'
import type { ElementRange } from '../canvas/lib/element-resample'
import type { InspectorValues, CellSelectionInfo } from '../ui/Inspector'
import type { CellIdentityEntry, GridOps } from '../canvas/components/main'

/** S2/spec 144: where a live cell sits - origin (editing), display (scene) and scene presence. */
type CellMeta = { x: number; y: number; displayX?: number; displayY?: number; scene?: boolean }

const DEFAULT_PANEL: InspectorValues = {
  // T164 base look: cells at full size (cell scale 1 = the full cell), square grid (padding 0), corners 0.5
  scale: 1, rotation: 0, opacity: 100, padding: 0,
  ink: '#202020', paper: '#E8E5E8', offsetX: 0, offsetY: 0,
  cornerRadius: 0.5, innerRadius: 1, goop: 0.35, invert: false,
  cornerFactors: [1, 1, 1, 1],
  elementOffsetX: 0, elementOffsetY: 0, elementRotation: 0, elementScale: 1, elementOpacity: 100,
  animationPreset: 'smooth',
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
  const [brushSize, setBrushSize] = useState(1)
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
  // to their coordinate (the id alone does not carry a position). S2/spec 144: the meta also carries
  // the display cell the ink occupies and whether it is in scene (the apron hides it from the list).
  const [cellMeta, setCellMeta] = useState<ReadonlyMap<number, CellMeta>>(() => new Map())
  const [cellNames, setCellNames] = useState<ReadonlyMap<number, string>>(() => new Map())
  // T177: cells focused from a layer row or an audio preset row (hover), highlighted on the canvas.
  // T193: the canvas focus highlight is a query. Hover shows it, a click pins it (it must stay
  // visible after the pointer leaves, like a queried audio preset), a canvas selection clears it.
  const [hoverFocus, setHoverFocus] = useState<CellCoord[] | null>(null)
  const [pinnedFocus, setPinnedFocus] = useState<CellCoord[] | null>(null)
  const focusCells = hoverFocus ?? pinnedFocus
  // T173: the ink grid rect on the canvas (CSS px), so overlays line up with the drawn cells.
  const [gridLayout, setGridLayout] = useState<{ left: number; top: number; width: number; height: number; cell: number } | null>(null)
  // last identity id seen per selected cell: 1 -> 0 means the cell lost its ink (erased)
  const lastSelIds = useRef(new Map<string, number>())
  const [cellPick, setCellPick] = useState<CellPickRequest | null>(null)
  // T194: the picking workflow reports its cells to the lateral bar (count + chips).
  const [pickSelection, setPickSelection] = useState<CellCoord[]>([])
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
  // T205: base trims of the dancing effect (scatter, speed), edited from the calibration menu and
  // shared by the canvas and the dock.
  const [dancingBase, setDancingBase] = useState<Partial<DancingParams>>({})
  // T151: the CPU/GPU parity harness needs the probe hooks; they stay off unless the URL asks for them.
  const fieldProbe = import.meta.env.DEV && new URLSearchParams(window.location.search).has('fieldProbe')
  const [glyph, setGlyph] = useState<GlyphId>('heart')
  const [panelValues, setPanelValues] = useState<InspectorValues>({ ...DEFAULT_PANEL })
  const previewConfig = useMemo(() => previewConfigFrom(panelValues, columns, rows, glyph), [panelValues, columns, rows, glyph])
  // Cell picking runs on the real canvas: ReactTo hides its float and this
  // request frames the canvas; confirm/cancel restore the panel.
  const openCellPicker: OpenCellPicker = (initial, title, onConfirm, onCancel) => {
    setPickSelection([...initial])
    setCellPick({ initial: [...initial], title, onConfirm, onCancel })
  }
  const [presetRows, setPresetRows] = useState<PresetRow[]>(() => defaultPresetRows())
  const patchPanel = (patch: Partial<InspectorValues>) => {
    setPanelValues((prev) => ({ ...prev, ...patch }))
    // The knob is the origin of a bound parameter: moving it shifts the row window with it,
    // instead of being silently overridden by the absolute range (element scale was dead).
    if (patch.elementScale !== undefined) {
      setPresetRows((rows) => shiftRangeOrigin(rows, 'element.scale', patch.elementScale as number))
    }
  }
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
    // 1 = the full cell (CELL_PROPERTIES.size default), 0 = no ink
    size: panelValues.scale,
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
  const onPruneCellOverrides = (entries: CellIdentityEntry[]) => {
    const alive = entries.map((entry) => entry.id)
    const aliveSet = new Set(alive)
    setCellOverrides((prev) => pruneOverrides(prev, alive))
    setCellDraft((prev) => (prev ? pruneOverrides(prev, alive) : prev))
    // T168: the canvas is the source of the id -> coordinate registry behind the layers panel.
    setCellMeta(new Map(entries.map((entry) => [entry.id, { x: entry.x, y: entry.y, displayX: entry.displayX, displayY: entry.displayY, scene: entry.scene }])))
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
        sceneX: meta.displayX, sceneY: meta.displayY, scene: meta.scene,
        name: cellNames.get(id) ?? `Cell ${meta.x + 1}·${meta.y + 1}`,
        selected: selectedKeys.has(`${meta.x}:${meta.y}`),
      })
    }
    return out.sort((a, b) => a.y - b.y || a.x - b.x)
  }, [previewOverrides, cellMeta, cellNames, selCells])
  const renameCell = (id: number, name: string) =>
    setCellNames((prev) => new Map(prev).set(id, name))
  // T206: every enabled audio modulation is a layer of the Audio targets section, cells and depth
  // included; the live level of a row is its source read from the engine.
  const audioLayers = useMemo<LayerAudioTarget[]>(() => presetRows
    .filter((row) => row.enabled)
    .map((row) => ({
      id: row.id,
      target: rowTargetKey(row) ?? 'cell.size',
      cells: row.scope === 'cells' ? row.cells.map((c) => ({ x: c.x, y: c.y })) : [],
      depth: row.depth,
    })), [presetRows])
  const sampleRowLevel = (rowId: string): number => {
    const row = presetRows.find((item) => item.id === rowId)
    const preset = row ? PRESET_COPY.find((item) => item.id === row.presetId) : null
    const engine = audio.engine
    if (!engine) return 0
    return Math.max(0, Math.min(1, engine.value(preset?.reactTo ?? 'db')))
  }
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
    // the clicked cell stays highlighted on the canvas: pin the query, don't rely on hover
    setPinnedFocus([{ x: cell.x, y: cell.y }])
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
    setPinnedFocus(null)
  }
  const cancelCellDraft = () => {
    setCellDraft(null)
    setSelCells([])
    setPinnedFocus(null)
  }
  // T194: the lateral bar drives the same confirm/cancel the picker exposes to Enter/Esc.
  const confirmPick = () => {
    if (!cellPick || !pickSelection.length) return
    const confirm = cellPick.onConfirm
    const cells = pickSelection
    setCellPick(null)
    confirm(cells)
  }
  const cancelPick = () => {
    if (!cellPick) return
    const cancel = cellPick.onCancel
    setCellPick(null)
    cancel()
  }
  // T195: one cell session for the Inspector header - picking creates rows, selection edits cells.
  // S6/spec 144: the chips follow the registry, so a selected cell shows where its ink is now and
  // whether it is in scene (the origin stays the editing identity).
  const sceneAt = useMemo(() => {
    const out = new Map<string, CellMeta>()
    for (const meta of cellMeta.values()) out.set(`${meta.x}:${meta.y}`, meta)
    return out
  }, [cellMeta])
  const withScene = (cells: CellCoord[]) => cells.map((c) => {
    const meta = sceneAt.get(`${c.x}:${c.y}`)
    return meta ? { ...c, displayX: meta.displayX, displayY: meta.displayY, scene: meta.scene } : c
  })
  const cellSelection: CellSelectionInfo | null = cellPick
    ? {
        mode: 'pick', title: cellPick.title, cells: withScene(pickSelection), cellNames: cellNamesAt,
        onConfirm: confirmPick, onCancel: cancelPick,
      }
    : cellDraft
      ? {
          mode: 'edit', title: 'Cell edits', cells: withScene(selCells), cellNames: cellNamesAt,
          tool: cellTool, onTool: setCellTool,
          onConfirm: confirmCellDraft, onCancel: cancelCellDraft,
        }
      : null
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
    if (!canAssignBinding(presetRows, target, scope, selCells)) return
    const row = makeReactivityRow({
      target, base, max, scope,
      // T167/T191: the binding covers every selected cell no other binding owns yet.
      cells: scope === 'cells' ? freeCellsFor(presetRows, target, selCells) : [],
      label,
    })
    setPresetRows((prev) => [row, ...prev])
    openReactivity(row.id)
  }
  const removeReactivity = (target: PropertyPath, scope: 'shape' | 'cells') =>
    applyPresetRows(removeBinding(presetRows, target, scope, selCells))
  // T192: the cell-group actions from the row menu. Ownership decides what each action touches;
  // assign/ignore create a new binding (ignore copies the source group's modulation).
  const cellReactivity = (
    action: ReactivityAction, target: PropertyPath, base: number, max: number, label: string,
  ) => {
    const ownership = selectionOwnership(presetRows, target, selCells)
    if (!reactivityActions(ownership).includes(action)) return
    const outcome = applyReactivityAction(presetRows, ownership, action)
    let next = outcome.rows
    if (outcome.newCells.length) {
      const source = outcome.sourceRowId ? presetRows.find((row) => row.id === outcome.sourceRowId) ?? null : null
      const created = source
        ? forkBinding(source, outcome.newCells)
        : makeReactivityRow({ target, base, max, scope: 'cells', cells: outcome.newCells, label })
      next = [created, ...next]
      openReactivity(created.id)
    } else if (action === 'merge' && ownership.groups[0]) {
      openReactivity(ownership.groups[0].rowId)
    }
    setPresetRows(next)
    if (action === 'delete') {
      const owned = new Set([...ownership.owners.keys()])
      setSelCells((prev) => prev.filter((c) => !owned.has(`${c.x}:${c.y}`)))
    }
  }
  // T191: deleting a binding releases its cells from the selection - an orange border must not
  // outlive the modulation it was working on. Cells still covered by another row stay.
  const applyPresetRows = (next: PresetRow[]) => {
    const kept = new Set(next.map((row) => row.id))
    // a removed row can take the hovered cells with it: the pointer leave never fires, so the
    // focus would stay lit on the canvas. Clear it with the row.
    if (presetRows.some((row) => !kept.has(row.id))) setHoverFocus(null)
    const released = new Set(
      presetRows
        .filter((row) => !kept.has(row.id) && row.scope === 'cells')
        .flatMap((row) => row.cells.map((c) => `${c.x}:${c.y}`)),
    )
    if (released.size) {
      const still = new Set(next.filter((row) => row.scope === 'cells').flatMap((row) => row.cells.map((c) => `${c.x}:${c.y}`)))
      for (const key of still) released.delete(key)
      if (released.size) setSelCells((prev) => prev.filter((c) => !released.has(`${c.x}:${c.y}`)))
    }
    setPresetRows(next)
  }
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
            targets={audioLayers}
            onHover={(cell) => setHoverFocus(cell ? [{ x: cell.x, y: cell.y }] : null)}
            onSelect={focusCell}
            onRename={renameCell}
            onExitCellMode={() => { setSelCells([]); setPinnedFocus(null) }}
            onAudioTarget={openReactivity}
            onAudioHover={setHoverFocus}
            sampleLevel={sampleRowLevel}
          />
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
                cellSize={panelValues.scale}
                cellRotation={panelValues.rotation}
                cellOpacity={panelValues.opacity / 100}
                elementOffsetX={panelValues.elementOffsetX}
                elementOffsetY={panelValues.elementOffsetY}
                elementRotation={panelValues.elementRotation}
                elementScale={panelValues.elementScale}
                animationPreset={panelValues.animationPreset}
                elementOpacity={panelValues.elementOpacity / 100}
                cornerRadius={panelValues.cornerRadius}
                cornerFactors={panelValues.cornerFactors}
                dancing={dancingBase}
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
                onCellSelect={(cell) => { setPinnedFocus(null); if (cell) addSelCell(cell); else setSelCells([]) }}
                onCellToggle={(cell) => { setPinnedFocus(null); toggleSelCell(cell) }}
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
                  onCancel={cancelPick}
                  onSelectionChange={setPickSelection}
                />
              ) : null}
              {cellDraft && !cellPick ? <div className="canvas-frame" aria-hidden /> : null}
            </div>
            {!cellPick ? (
              <>
                <div className="canvas-toolbar">
                  <Toolbar tool={tool} onSelect={setTool} />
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
          live={live}
          feed={knobFeed}
          elementRange={elementRange}
          values={panelValues}
          onValues={patchPanel}
          glyph={glyph}
          onGlyph={(id) => setGlyph(id as GlyphId)}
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
          onCellReactivity={cellReactivity}
          onOpenReactivity={openReactivity}
          onExportSvg={async () => {
            const fn = svgRef.current
            return fn ? fn() : null
          }}
          onColumns={setColumns}
          onRows={setRows}
          cellSelection={cellSelection}
        />
      </div>
      <AudioDock
        expanded={dockOpen}
        onToggle={() => setDockOpen((value) => !value)}
        audio={audio}
        rows={presetRows}
        onRows={applyPresetRows}
        zoom={zoom}
        onZoom={setZoom}
        onPickCanvas={openCellPicker}
        previewConfig={previewConfig}
        previewGridRef={gridRef}
        focusBinding={reactivityFocus}
        cellNames={cellNamesAt}
        onHoverCells={setHoverFocus}
        dancing={dancingBase}
        onDancing={(change) => setDancingBase((prev) => ({ ...prev, ...change }))}
        elementRange={elementRange}
      />
    </div>
  )
}
