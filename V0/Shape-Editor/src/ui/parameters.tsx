// parameters.tsx — T139 slice 1: reduced inspector. Header + Grid / Tool / Look / Export,
// no tabs. Row model: v0-bench/sections.json. Deviations: see T139 ticket.
import { useState } from 'react'
import { renderControl, visible, ModulationDiamond, type ModulatedProp, type Schema, type Control } from '../controls-ui'
import CellsInspector from './cells-inspector'
import AdvancedPanel from './advanced-panel'
import { liveValue, baseFromLive } from '../lib/modulated-row'
import {
  ADVANCED_PANEL_BY_SECTION,
  closeAdvancedPanel,
  initialAdvancedPanelState,
  isAdvancedPanelOpen,
  linkedJunctionProps,
  toggleAdvancedPanel,
} from '../lib/advanced-panels'
import type { CellOverride, GlobalCellDefaults, CellPropertyName } from '../lib/cell-field'
import type { CellOverrideStore } from '../lib/cell-overrides'
import type { CellCoord } from '../lib/audio'

type Props = {
  schema: Schema
  values: Record<string, any>
  set: (prop: string, v: any) => void
  onReset: () => void
  modulated?: Record<string, ModulatedProp>
  selectedCellIds?: readonly number[]
  cellGlobals?: GlobalCellDefaults
  cellOverrides?: CellOverrideStore
  onCellPatch?: (ids: readonly number[], patch: CellOverride) => void
  shapeSelected?: boolean
  onScope?: (shape: boolean) => void
  onClearSelection?: () => void
  cellLive?: Map<string, ModulatedProp>
  selectedCoords?: readonly CellCoord[]
  hoveredCoord?: CellCoord | null
  onExportSvg?: () => void
}

/** T139: Shape base rows (editable globals) with inverse control mapping. */
const SHAPE_BASE: { cell: CellPropertyName; control: string; min: number; max: number }[] = [
  { cell: 'roundness', control: 'cornerRadius', min: 0, max: 1 },
  { cell: 'padding', control: 'padding', min: 0, max: 0.3 },
  { cell: 'innerRadius', control: 'innerRadius', min: 0, max: 0.5 },
  { cell: 'goopDiameter', control: 'goop', min: 0, max: 1 },
  { cell: 'goopForce', control: 'goopStrength', min: 0, max: 1 },
  { cell: 'goopDecay', control: 'goopDecay', min: 0, max: 1 },
  { cell: 'bridgePinch', control: 'goopProfile', min: 0, max: 1 },
]

const GLYPH_CARDS = ['heart', 'arrow', 'smiley', 'A']

function GlyphCards({ values, set }: { values: Record<string, any>; set: (prop: string, v: any) => void }) {
  const [pick, setPick] = useState<string | null>(null)
  const current = pick ?? values.glyph
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ color: '#888', fontSize: 11, marginBottom: 4 }}>GLYPH REFERENCES</div>
      <div style={{ display: 'flex', gap: 6 }}>
        {GLYPH_CARDS.map((g) => (
          <button key={g} onClick={() => setPick(g)} title={`Pick ${g}`}
            style={{ width: 64, height: 66, borderRadius: 8, cursor: 'pointer',
              border: current === g ? '2px solid #8b5cf6' : '1px solid #444',
              background: '#1c1c1c', color: '#bbb', fontSize: 10 }}>{g}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <button disabled title="Gallery pending" style={{ background: '#222', color: '#666', border: '1px solid #333', borderRadius: 4, padding: '4px 10px' }}>Browse all</button>
        <button onClick={() => current && set('glyph', current)} disabled={!pick} title="Insert the picked glyph into the scene"
          style={{ background: pick ? '#8b5cf6' : '#222', color: pick ? '#fff' : '#666', border: '1px solid #333', borderRadius: 4, padding: '4px 10px', cursor: pick ? 'pointer' : 'default' }}>Insert into scene</button>
      </div>
    </div>
  )
}

const sectionTitle: React.CSSProperties = { margin: '10px 0 4px', fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: '#c9b8ff' }

export default function Parameters({ schema, values, set, onReset, modulated = {}, selectedCellIds = [], cellGlobals, cellOverrides = new Map(), onCellPatch, shapeSelected, onScope, onClearSelection, cellLive, selectedCoords = [], hoveredCoord = null, onExportSvg }: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({ Glyph: true, Corners: true })
  const [advanced, setAdvanced] = useState(initialAdvancedPanelState)
  const [format, setFormat] = useState('svg')
  const linkedProps = new Set(linkedJunctionProps(advanced))
  const controlsByProp = new Map<string, Control>()
  for (const s of schema.sections) for (const c of s.controls) if (!controlsByProp.has(c.prop)) controlsByProp.set(c.prop, c)
  const renderRow = (prop: string) => {
    const c = controlsByProp.get(prop)
    if (!c || !visible(c, values)) return null
    return (
      <div key={c.prop} style={{ marginBottom: 2 }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
          <span>{c.label || c.prop}</span>
          {modulated[c.prop] && <ModulationDiamond title={`Modulated by ${modulated[c.prop].source}`} />}
        </label>
        {renderControl(c, values[c.prop], (v) => set(c.prop, v), modulated[c.prop])}
      </div>
    )
  }

  const tool = String(values.tool ?? 'toggle')
  const selectionCount = selectedCellIds.length
  const pill = (active: boolean) => ({
    padding: '2px 8px', cursor: 'pointer', borderRadius: 4,
    background: active ? '#8b5cf6' : '#222', color: active ? '#fff' : '#bbb', border: '1px solid #333',
  })
  const scopeButtons = onScope ? (<>
    <button onClick={() => onScope(false)} aria-pressed={!shapeSelected} title="Edit cells" style={pill(!shapeSelected)}>Cells</button>
    <button onClick={() => onScope(true)} aria-pressed={!!shapeSelected} title="Edit shape" style={pill(!!shapeSelected)}>Shape</button>
  </>) : null

  const setShapeBase = (cell: CellPropertyName, control: string, n: number) => {
    if (control === 'innerRadius' && n > 0 && values.innerCorners === false) set('innerCorners', true)
    set(control, n)
  }
  const shapeBaseRows = cellGlobals ? SHAPE_BASE.map(({ cell, control, min, max }) => {
    const baseVal = cellGlobals[cell] ?? 0
    const mod = modulated[control]
    const shown = mod ? liveValue(baseVal, mod.delta, min, max) : baseVal
    return (
      <div key={cell} style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '6px 0' }}>
        {mod && <ModulationDiamond title={`Modulated by ${mod.source}`} />}
        <span style={{ flex: 1 }}>{cell}</span>
        <input type="range" aria-label={`Shape ${cell}`} min={min} max={max} step={0.01} value={shown}
          onChange={(e) => setShapeBase(cell, control, mod ? baseFromLive(Number(e.target.value), mod.delta, min, max) : Number(e.target.value))}
          style={{ flex: 1 }} />
        <span style={{ width: 42, textAlign: 'right' }}>{baseVal.toFixed(2)}</span>
      </div>
    )
  }) : null

  const glyphPanel = <GlyphCards values={values} set={set} />

  return (
    <aside style={{ width: 320, flex: 'none', background: '#111', color: '#eee', borderLeft: '1px solid #333', overflow: 'auto', fontFamily: 'system-ui', fontSize: 12 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px' }}>
        <strong>Inspector</strong>
        <button onClick={onReset} style={{ background: '#333', color: '#eee', border: 'none', padding: '2px 8px', cursor: 'pointer' }}>Reset</button>
      </header>

      <div data-role="tool-panel" role="group" aria-label="Tool switch" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid #333' }}>
        {(['toggle', 'draw', 'erase', 'select'] as const).map((t) => (
          <button key={t} onClick={() => set('tool', t)} aria-pressed={tool === t} title={`${t} tool`}
            style={{ ...pill(tool === t), textTransform: 'capitalize' }}>{t}</button>
        ))}
      </div>

      <div style={{ padding: 8 }}>
        <div style={sectionTitle}>Grid</div>
        {(['Glyph', 'Corners'] as const).flatMap((title) => {
          const s = schema.sections.find((x) => x.title === title)
          if (!s) return []
          const skip = title === 'Glyph'
            ? new Set(['presetScale', 'fillSpeed', 'diagonalGoop', 'glyph', 'outside', 'randomDensity', 'seed'])
            : new Set<string>()
          const mainControls = s.controls.filter((c) => visible(c, values) && !c.advanced && !skip.has(c.prop))
          const advancedControls = s.controls.filter((c) => c.advanced && visible(c, values))
          const panelId = ADVANCED_PANEL_BY_SECTION[title]
          const out = [(
            <details key={title} open={open[title] ?? true}
              onToggle={(e) => { const isOpen = e.currentTarget.open; setOpen((prev) => ({ ...prev, [title]: isOpen })) }}
              style={{ marginBottom: 8, border: '1px solid #333', borderRadius: 6, padding: 8 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{title}</summary>
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {mainControls.map((c) => {
                  const linked = linkedProps.has(c.prop)
                  return (
                    <div key={c.prop} data-linked={linked ? 'true' : undefined}
                      style={linked ? { boxShadow: '0 0 0 1px #8b5cf6', borderRadius: 4, padding: 4 } : undefined}>
                      <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
                        <span>{c.label || c.prop}</span>
                        {modulated[c.prop] && <ModulationDiamond title={`Modulated by ${modulated[c.prop].source}`} />}
                      </label>
                      {renderControl(c, values[c.prop], (v) => set(c.prop, v), modulated[c.prop])}
                    </div>
                  )
                })}
                {panelId && (
                  <AdvancedPanel
                    panelId={panelId}
                    open={isAdvancedPanelOpen(advanced, panelId)}
                    controls={advancedControls}
                    values={values}
                    set={set}
                    modulated={modulated}
                    onToggle={() => setAdvanced((prev) => toggleAdvancedPanel(prev, panelId))}
                    onClose={() => setAdvanced((prev) => closeAdvancedPanel(prev, panelId))}
                  />
                )}
              </div>
            </details>
          )]
          if (title === 'Glyph') out.push(
            <details key="float-glyph-setup" open={false}
              style={{ marginBottom: 8, border: '1px solid rgba(139,92,246,0.45)', borderRadius: 6, padding: 8, background: '#15121d' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Advanced: glyph setup</summary>
              <div style={{ marginTop: 8 }}>{renderRow('glyph')}{renderRow('outside')}{renderRow('randomDensity')}{renderRow('seed')}</div>
            </details>,
          )
          if (title === 'Corners') out.push(<div key="glyph-cards">{glyphPanel}</div>)
          return out
        })}
        <div style={sectionTitle}>Tool · {tool}</div>
        {tool === 'select' && (<>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            {scopeButtons}
            <span style={{ color: '#888', fontSize: 11 }}>{selectionCount ? `${selectionCount} cell${selectionCount > 1 ? 's' : ''}` : 'no cell'}</span>
            {onClearSelection && <button onClick={onClearSelection} disabled={selectionCount === 0} title="Clear selection (Esc)"
              style={{ ...pill(false), cursor: selectionCount ? 'pointer' : 'default', opacity: selectionCount ? 1 : 0.5 }}>Clear</button>}
          </div>
          <div style={{ color: '#888', fontSize: 11, margin: '6px 0 2px' }}>Shape base</div>
          {shapeBaseRows}
          {cellGlobals && onCellPatch
            ? <CellsInspector ids={selectedCellIds} globals={cellGlobals} overrides={cellOverrides} onPatch={onCellPatch} cellLive={cellLive} selectedCoords={selectedCoords} hoveredCoord={hoveredCoord} />
            : <div style={{ color: '#888' }}>Cell inspector unavailable.</div>}
          {glyphPanel}
        </>)}
        {tool === 'draw' && (<>
          {renderRow('brushSize')}
          <div style={{ display: 'flex', gap: 6, margin: '6px 0' }}>{scopeButtons}</div>
          {renderRow('paintFlash')}
          {glyphPanel}
        </>)}
        {tool === 'toggle' && (<>
          {renderRow('brushSize')}
          <div style={{ display: 'flex', gap: 6, margin: '6px 0' }}>{scopeButtons}</div>
          {glyphPanel}
        </>)}
        {tool === 'erase' && (<>
          {renderRow('brushSize')}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '6px 0' }}>
            {onClearSelection && <button onClick={onClearSelection} disabled={selectionCount === 0} title="Clear selection (Esc)"
              style={{ ...pill(false), cursor: selectionCount ? 'pointer' : 'default', opacity: selectionCount ? 1 : 0.5 }}>Clear</button>}
          </div>
          {glyphPanel}
        </>)}

        <div style={sectionTitle}>Look</div>
        <div style={{ color: '#888', fontSize: 11, margin: '6px 0 2px' }}>Style</div>
        {renderRow('look')}
        {renderRow('inkColor')}
        {renderRow('paperColor')}
        <div style={{ color: '#888', fontSize: 11, margin: '6px 0 2px' }}>Color</div>
        {renderRow('invert')}
        {renderRow('hueShift')}
        <div style={{ color: '#666', fontSize: 10 }}>Hue R/G/B separati in arrivo (T136).</div>
        <div style={{ color: '#888', fontSize: 11, margin: '6px 0 2px' }}>Background</div>
        {renderRow('gridlines')}
        {renderRow('vignette')}
        {renderRow('grain')}
        <div style={{ color: '#666', fontSize: 10 }}>Texture select in arrivo: per ora il grain fa da texture.</div>
        <div style={{ color: '#888', fontSize: 11, margin: '6px 0 2px' }}>Grid look</div>
        {renderRow('lineFollowsInk')}
        {renderRow('lineColor')}
        {renderRow('lineOpacity')}
        {renderRow('gridWidth')}
        <div style={{ color: '#888', fontSize: 11, margin: '6px 0 2px' }}>Pixel resolution</div>
        {renderRow('resolutionScale')}
        <div style={{ color: '#666', fontSize: 10 }}>Lower values give an 8-bit / pixelated canvas. 100% = sharp.</div>

        <div style={sectionTitle}>Export</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '6px 0' }}>
          <span style={{ flex: 1 }}>Format</span>
          <select value={format} onChange={(e) => setFormat(e.target.value)} style={{ flex: 1 }}>
            <option value="svg">SVG</option>
            <option value="png" disabled title="PNG export pending">PNG (pending)</option>
            <option value="mp4" disabled title="Video export pending">MP4 (pending)</option>
            <option value="gif" disabled title="Video export pending">GIF (pending)</option>
          </select>
        </div>
        <div style={{ color: '#666', fontSize: 10 }}>Background always included, images and video, any format.</div>
        <div style={{ display: 'flex', marginTop: 8 }}>
          <span style={{ flex: 1 }} />
          {onExportSvg && <button onClick={onExportSvg} title="Export the current field as SVG"
            style={{ background: '#8b5cf6', color: '#fff', border: 'none', borderRadius: 4, padding: '4px 12px', cursor: 'pointer' }}>Export</button>}
        </div>

        <details open={false}
          style={{ marginTop: 12, marginBottom: 8, border: '1px dashed #444', borderRadius: 6, padding: 8 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#888' }}>Debug · workbench leftovers</summary>
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {[
              'border', 'borderWidth', 'gridOverInk',
              'circles', 'circleStroke', 'circleScale', 'circleFill', 'circleFillColor', 'circleInFilled',
              'framePadding',
              'effect', 'effectColor', 'effectOpacity', 'effectSize', 'shadowX', 'shadowY',
              'hover', 'hoverColor', 'hoverEase',
              'presetScale', 'fillSpeed', 'diagonalGoop',
            ].map((prop) => <div key={prop}>{renderRow(prop)}</div>)}
          </div>
        </details>
      </div>
    </aside>
  )
}
