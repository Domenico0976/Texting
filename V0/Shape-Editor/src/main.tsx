import { StrictMode, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import Variant0, { type FieldDebugSnapshot } from './components/main.tsx'
import Variant1 from './components/dense-riso.tsx'
import Variant2 from './components/midnight-minimal.tsx'
import { ControlsPanel, useControls } from './controls-ui'
import { AudioEngine, configFromPreset, type CellAudioConfig, type CellAudioDebug, type CellCoord } from './lib/audio'
import Parameters from './ui/parameters'
import Timeline from './ui/timeline'
import { makePresetRow, toggleRowCell, type PresetRow } from './lib/preset-row'
import ToolPanel from './ui/tool-panel'
import { cellGlobalsFromControls, type CellOverride } from './lib/cell-field'
import { applyCellPatch } from './lib/cell-inspector'
import { buildCellLive, buildModulatedMap } from './lib/modulated-feed'
import { pruneOverrides } from './lib/cell-overrides'
import { METABALL_PRESETS, metaballStyleForGlyph } from './lib/metaball-presets'
import rawSchema from '../controls/main.json'
const schema = (rawSchema as any).story

const values0 = {"glyph":"reference","presetScale":true,"randomDensity":0.47,"outside":"empty","gridWidth":0.3,"borderWidth":0.3,"lineOpacity":0.44,"circleScale":1,"circleStroke":0.3,"circleInFilled":false,"invert":false,"effect":"none","paused":false,"hud":false,"showField":false,"showCells":false,"fps":false,"offsetX":0.105,"framePadding":13.5,"tone":"neutral","gamma":0.85,"brushSize":2,"tool":"toggle"}
const values1 = {"glyph":"reference","columns":15,"rows":15,"presetScale":true,"outside":"empty","gridWidth":0.3,"borderWidth":0.6,"lineFollowsInk":false,"lineColor":"#2a5cab","lineOpacity":0.38,"gridOverInk":false,"circleScale":1,"circleStroke":0.3,"circleInFilled":false,"inkColor":"#e8442e","paperColor":"#f4ecd8","invert":false,"effect":"none","paused":false,"hud":false,"showField":false,"showCells":false,"fps":false}
const values2 = {"glyph":"reference","presetScale":true,"outside":"empty","gridWidth":0.3,"border":false,"borderWidth":0.3,"lineOpacity":0.14,"gridOverInk":false,"circles":false,"circleStroke":0.3,"circleInFilled":false,"inkColor":"#f1ece2","paperColor":"#0e0e11","invert":false,"effect":"none","vignette":0.6,"framePadding":16,"paused":false,"hud":false,"showField":false,"showCells":false,"fps":false}

const variants: Record<string, ComponentType<any>> = {
  "var_76b859b6-a75a-41da-95d8-91908139cde9": Variant0,
  "var_99b619b5-168a-484b-a4ae-f312f490c260": Variant1,
  "var_b76cb20b-8691-4990-adbb-46322c7561bf": Variant2,
}
const byName: Record<string, string> = {
  "Main": "var_76b859b6-a75a-41da-95d8-91908139cde9",
  "Dense Riso": "var_99b619b5-168a-484b-a4ae-f312f490c260",
  "Midnight Minimal": "var_b76cb20b-8691-4990-adbb-46322c7561bf",
}
const initialById: Record<string, any> = {
  "var_76b859b6-a75a-41da-95d8-91908139cde9": values0,
  "var_99b619b5-168a-484b-a4ae-f312f490c260": values1,
  "var_b76cb20b-8691-4990-adbb-46322c7561bf": values2,
}

function App() {
  const searchParams = new URLSearchParams(location.search)
  const requested = searchParams.get('variant')
  const fieldProbe = searchParams.has('fieldProbe')
  const [fieldDebug, setFieldDebug] = useState<FieldDebugSnapshot | null>(null)
  const [variantId, setVariantId] = useState<string>(
    (requested && (variants[requested] ? requested : byName[requested])) || "var_76b859b6-a75a-41da-95d8-91908139cde9"
  )
  const fixtureInitial = useMemo(() => {
    const initial = { ...initialById[variantId] }
    if (fieldProbe) {
      const columns = searchParams.get('columns'), rows = searchParams.get('rows')
      if (columns !== null && Number.isFinite(Number(columns))) initial.columns = Math.max(2, Math.min(64, Math.round(Number(columns))))
      if (rows !== null && Number.isFinite(Number(rows))) initial.rows = Math.max(2, Math.min(64, Math.round(Number(rows))))
    }
    return initial
  }, [variantId, fieldProbe])
  const { values, set, reset } = useControls(schema as any, fixtureInitial)
  const audioRef = useRef<AudioEngine | null>(null)
  const svgExportRef = useRef<(() => Promise<string>) | null>(null)
  if (!audioRef.current) audioRef.current = new AudioEngine()
  const [selectedCell, setSelectedCell] = useState<CellCoord | null>(null)
  const [shapeSelected, setShapeSelected] = useState(false)
  const [cells, setCells] = useState<CellCoord[]>([])
  const [selectedCellIds, setSelectedCellIds] = useState<number[]>([])
  // T135: hovered cell reported by the canvas; the Cells inspector follows it (fallback: first selected).
  const [hoveredCell, setHoveredCell] = useState<CellCoord | null>(null)
  const [cellOverrides, setCellOverrides] = useState<Map<number, CellOverride>>(new Map())
  const cellGlobals = useMemo(() => {
    const globals = cellGlobalsFromControls(values)
    const style = metaballStyleForGlyph(String(values.glyph))
    return style ? { ...globals, ...METABALL_PRESETS[style].globals } : globals
  }, [values])
  const [selectionEpoch, setSelectionEpoch] = useState(0)
  const [additive, setAdditive] = useState(false)
  const [debugRing, setDebugRing] = useState(false)
  const [fps, setFps] = useState(0)
  useEffect(() => {
    let raf = 0, n = 0, t0 = performance.now()
    const tick = () => { n++; const t = performance.now(); if (t - t0 >= 500) { setFps(Math.round((n * 1000) / (t - t0))); n = 0; t0 = t } raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  const [audioConfig, setAudioConfig] = useState<CellAudioConfig>({ ...configFromPreset('bass'), enabled: false, devPreset: 'Bass', range: [1, 0.55], force: 0.75 })
  const [controlsOpen, setControlsOpen] = useState(false)
  // T73: the dock starts empty; a row is created by binding a React-to path and parameter.
  const [presetRows, setPresetRows] = useState<PresetRow[]>([])
  const [activeRowId, setActiveRowId] = useState<string | null>(null)
  const [rowPickMode, setRowPickMode] = useState(false)
  const activePresetRow = presetRows.find((r) => r.id === activeRowId) ?? null
  const addPresetRow = (): string => {
    const id = `r${Date.now()}`
    const target = shapeSelected ? 'Whole Shape' : selectedCell ? `Cell ${selectedCell.x + 1}·${selectedCell.y + 1}` : 'Whole Shape'
    setPresetRows((rows) => [...rows, makePresetRow(id, { scene: 'Grid', element: target, param: '' }, '')])
    setActiveRowId(id)
    setRowPickMode(false)
    return id
  }
  // T82: rows execute in the renderer's pure preset runtime. ActiveRowId is editing state only.
  // The global audio config remains the no-row fallback and the transport's master enable.
  useEffect(() => {
    const hasEnabledBinding = presetRows.some((r) => r.enabled && r.modulations.some((m) => m.enabled !== false))
    if (hasEnabledBinding) setAudioConfig((c) => c.enabled ? c : { ...c, enabled: true })
  }, [presetRows])
  const previewTimer = useRef<number | null>(null)
  const previewRange = (id: string, range: [number, number]) => {
    const original = presetRows.find((r) => r.id === id)?.range
    if (!original) return
    setPresetRows((rows) => rows.map((r) => (r.id === id ? { ...r, range } : r)))
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current)
    previewTimer.current = window.setTimeout(() => {
      setPresetRows((rows) => rows.map((r) => (r.id === id ? { ...r, range: original } : r)))
    }, 1200)
  }
  const activateRow = (id: string) => { setActiveRowId(id); setRowPickMode(false) }
  const pickRowCells = (enabled: boolean) => {
    setRowPickMode(enabled)
    if (enabled) set('tool', 'select')
  }
  const clearRowCells = () => {
    if (!activePresetRow || activePresetRow.scope !== 'cells') return
    setPresetRows((rows) => rows.map((r) => (r.id === activePresetRow.id ? { ...r, cells: [], path: { ...r.path, element: 'Cells' } } : r)))
    setSelectedCell(null); setCells([]); setSelectedCellIds([]); setSelectionEpoch((v) => v + 1)
  }
  const moveRowCells = (rowId: string, moved: CellCoord[]) => {
    setPresetRows((rows) => rows.map((r) => {
      if (r.id !== rowId || r.scope !== 'cells') return r
      const same = r.cells.length === moved.length && r.cells.every((c, i) => c.x === moved[i]?.x && c.y === moved[i]?.y)
      if (same) return r
      return { ...r, cells: moved.map((c) => ({ ...c })), path: { ...r.path, element: `Cells (${moved.length})` } }
    }))
  }
  const [audioDebug, setAudioDebug] = useState<CellAudioDebug | null>(null)
  // T60/T88: only show a row whose value the engine actually modulates. `cell.padding`
  // changes the effective packed primitive for the picked cells, not the global `padding` slider.
  // T135: every applied target maps to its control (shape.* via table, grid.lineWidth legacy).
  // shape.size has no control and stays out (dead row cut in T134).
  const modulated = useMemo(() => buildModulatedMap(audioDebug?.modulations), [audioDebug])
  // T135: per-cell live deltas keyed `${x}:${y}|cell.<prop>`, summed like the engine does.
  const cellLive = useMemo(() => buildCellLive(audioDebug?.modulations), [audioDebug])
  useEffect(() => () => audioRef.current?.stop(), [])

  // Cell picking: the canvas already reports the cell under a press when tool === 'select';
  // this is the entry point that switches the tool on and off and shows what is selected.
  const tool = values.tool as string | undefined
  const isSelect = tool === 'select'
  const prevTool = useRef<string>('toggle')
  const toggleSelect = () => {
    if (tool === 'select') set('tool', prevTool.current || 'toggle')
    else { prevTool.current = tool || 'toggle'; set('tool', 'select') }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      setAdditive(e.ctrlKey || e.metaKey)
      const el = e.target as HTMLElement | null
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')
      if (e.key === 'Escape') { setSelectedCell(null); setCells([]); setSelectedCellIds([]); setSelectionEpoch(v => v + 1); return }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key.toLowerCase() === 'c') { e.preventDefault(); toggleSelect() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const Variant = variants[variantId] ?? (() => null)
  const exportSvg = async () => {    const svg = await svgExportRef.current?.()
    if (!svg) return
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'shape-editor.svg'; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  // T130: single source for scope + selection clearing, shared by the toolbar and the inspector tool panel.
  const setScope = (shape: boolean) => { setShapeSelected(shape); setSelectionEpoch((n) => n + 1) }
  const clearSelection = () => {
    if (rowPickMode && activePresetRow?.scope === 'cells') { clearRowCells(); return }
    setSelectedCell(null); setCells([]); setSelectedCellIds([]); setSelectionEpoch((v) => v + 1)
  }

  // T61–T63: benchmark-mode shell. Canvas + grid, Levels bar in flow below it, Parameters sidebar
  // in flow at the right. Timeline comes back in T64.
  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <Variant
            {...values}
            audioEngine={audioRef.current}
            audioConfig={audioConfig}
            presetRows={presetRows}
            activeRowId={activeRowId}
            onRowCellsMove={moveRowCells}
            selectedCell={activePresetRow?.scope === 'cells' ? activePresetRow.cells[0] ?? null : selectedCell}
            selectedCells={activePresetRow?.scope === 'cells' ? activePresetRow.cells : cells}
            identitySelectedCells={cells}
            onSelectedCellIds={setSelectedCellIds}
            onPruneCellOverrides={(ids: number[]) => setCellOverrides((store) => pruneOverrides(store, ids))}
            cellOverrides={cellOverrides}
            fieldProbe={fieldProbe}
            onFieldDebug={fieldProbe ? setFieldDebug : undefined}
            svgExportRef={svgExportRef}
            selectionEpoch={selectionEpoch}
            shapeSelected={shapeSelected || activePresetRow?.scope === 'shape'}
            debugRing={debugRing}
            onCellSelect={(c: CellCoord | null) => {
              setSelectedCellIds([])
              setSelectionEpoch(v => v + 1)
              if (rowPickMode && activePresetRow?.scope === 'cells') {
                if (!c) return
                const next = toggleRowCell(activePresetRow.cells, c)
                setPresetRows((rows) => rows.map((r) => (r.id === activePresetRow.id
                  ? { ...r, cells: next, path: { ...r.path, element: next.length ? `Cells (${next.length})` : 'Cells' } }
                  : r)))
                setSelectedCell(next[0] ?? null)
                setCells(next)
                return
              }
              setSelectedCell(c)
              if (!c) return
              setCells((prev) => {
                const i = prev.findIndex((q) => q.x === c.x && q.y === c.y)
                if (i >= 0) return prev.filter((_, k) => k !== i)
                return additive ? [...prev, c] : [c]
              })
            }}
            onGroupMove={(moved: CellCoord[]) => { setSelectedCell(moved[0] ?? null); setCells(moved) }}
            onHoverCell={setHoveredCell}
            onAudioDebug={setAudioDebug}
          />
        </div>
        <ToolPanel
          tool={(values.tool ?? 'toggle') as 'toggle' | 'draw' | 'erase' | 'select'}
          brushSize={Number(values.brushSize ?? 1)}
          onTool={(t) => set('tool', t)}
          onBrush={(n) => set('brushSize', n)}
          shapeSelected={shapeSelected}
          onScope={setScope}
          cells={rowPickMode && activePresetRow?.scope === 'cells' ? activePresetRow.cells : cells}
          onClear={clearSelection}
          onExportSvg={exportSvg}
        />
        <Timeline
          engine={audioRef.current}
          debug={audioDebug}
          selected={selectedCell}
          activeRowId={activeRowId}
          onActivateRow={activateRow}
          onPickCells={pickRowCells}
          rows={presetRows}
          onRows={setPresetRows}
          onAddRow={addPresetRow}
          onPreviewRange={previewRange}
          statusLine={`size ${cellGlobals.size.toFixed(2)} pad ${cellGlobals.padding.toFixed(2)} goop ${cellGlobals.goopDiameter.toFixed(2)} pinch ${cellGlobals.bridgePinch.toFixed(2)} audio ${audioConfig.enabled ? 'on' : 'off'} ovr ${cellOverrides.size}`}
        />
      </div>
      <Parameters
        schema={schema as any}
        values={values}
        set={set}
        onReset={reset}
        modulated={modulated}
        selectedCellIds={selectedCellIds.filter((id) => id > 0)}
        cellGlobals={cellGlobals}
        cellOverrides={cellOverrides}
        onCellPatch={(ids, patch) => setCellOverrides((store) => applyCellPatch(store, ids, patch))}
        cellLive={cellLive}
        selectedCoords={rowPickMode && activePresetRow?.scope === 'cells' ? activePresetRow.cells : cells}
        hoveredCoord={hoveredCell}
        onExportSvg={exportSvg}
        shapeSelected={shapeSelected}
        onScope={setScope}
        onClearSelection={clearSelection}
      />
      <output data-role="runtime-debug" hidden>{JSON.stringify(audioDebug?.runtime ?? null)}</output>
      <output data-role="scene-debug" hidden>{JSON.stringify(audioDebug?.group ?? null)}</output>
      <output data-role="ink-debug" hidden>{JSON.stringify(audioDebug?.filledCells ?? null)}</output>
  <output data-role="field-debug" hidden>{JSON.stringify(fieldDebug)}</output>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
)
