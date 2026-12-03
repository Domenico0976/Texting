// T63 — Sezione parametri: tre tab (Forma / Look / General) che distribuiscono le 14 sezioni
// dello schema in dropdown. UI basica, nessun design system: la logica e` la stessa di ControlsPanel.
import { useState } from 'react'
import { renderControl, visible, type ModulatedProp, type Schema } from '../controls-ui'
import CellsInspector from './cells-inspector'
import AdvancedPanel from './advanced-panel'
import {
  ADVANCED_PANEL_BY_SECTION,
  closeAdvancedPanel,
  initialAdvancedPanelState,
  isAdvancedPanelOpen,
  linkedJunctionProps,
  toggleAdvancedPanel,
} from '../lib/advanced-panels'
import type { CellOverride, GlobalCellDefaults } from '../lib/cell-field'
import type { CellOverrideStore } from '../lib/cell-overrides'

type TabId = 'forma' | 'look' | 'general' | 'celle'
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
}

const TABS: { id: TabId; label: string; sections: string[] }[] = [
  { id: 'forma', label: 'Forma', sections: ['Glyph', 'Corners'] },
  { id: 'look', label: 'Look', sections: ['Grid lines', 'Circles', 'Look', 'Effect', 'Pointer', 'Shading'] },
  { id: 'general', label: 'General', sections: ['Motion', 'Film', 'Frame', 'Caption', 'Debug'] },
  { id: 'celle', label: 'Celle', sections: [] },
]
const TAB_OF: Record<string, TabId> = Object.fromEntries(
  TABS.flatMap((t) => t.sections.map((title) => [title, t.id])),
)
const FIRST_OPEN: Record<TabId, string> = { forma: 'Glyph', look: 'Grid lines', general: 'Motion', celle: '' }

export default function Parameters({ schema, values, set, onReset, modulated = {}, selectedCellIds = [], cellGlobals, cellOverrides = new Map(), onCellPatch }: Props) {
  const [tab, setTab] = useState<TabId>('forma')
  const [open, setOpen] = useState<Record<string, boolean>>({ Glyph: true, 'Grid lines': true, Motion: true })
  const [advanced, setAdvanced] = useState(initialAdvancedPanelState)
  const linkedProps = new Set(linkedJunctionProps(advanced))
  const sections = schema.sections.filter((s) => TAB_OF[s.title ?? ''] === tab)

  return (
    <aside style={{ width: 320, flex: 'none', background: '#111', color: '#eee', borderLeft: '1px solid #333', overflow: 'auto', fontFamily: 'system-ui', fontSize: 12 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px' }}>
        <strong>Parameters</strong>
        <button onClick={onReset} style={{ background: '#333', color: '#eee', border: 'none', padding: '2px 8px', cursor: 'pointer' }}>Reset</button>
      </header>
      <nav role="tablist" aria-label="Parameter sections" style={{ display: 'flex', padding: '0 6px', borderBottom: '1px solid #333' }}>
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            style={{
              flex: 1, padding: '6px 4px', cursor: 'pointer', background: 'transparent',
              color: tab === t.id ? '#c9b8ff' : '#aaa',
              border: 'none', borderBottom: tab === t.id ? '2px solid #8b5cf6' : '2px solid transparent',
            }}>
            {t.label}
          </button>
        ))}
      </nav>
      <div style={{ padding: 8 }}>
        {tab === 'celle' ? (
          cellGlobals && onCellPatch
            ? <CellsInspector ids={selectedCellIds} globals={cellGlobals} overrides={cellOverrides} onPatch={onCellPatch} />
            : <div style={{ color: '#888' }}>Cell inspector unavailable.</div>
        ) : sections.map((s, i) => {
          const title = s.title ?? `Section ${i + 1}`
          const panelId = ADVANCED_PANEL_BY_SECTION[title]
          const mainControls = s.controls.filter((c) => visible(c, values) && !(panelId && c.advanced))
          const advancedControls = panelId ? s.controls.filter((c) => c.advanced && visible(c, values)) : []
          return (
            <details key={title} open={!!open[title]}
              onToggle={(e) => { const isOpen = e.currentTarget.open; setOpen((prev) => ({ ...prev, [title]: isOpen })) }}
              style={{ marginBottom: 8, border: '1px solid #333', borderRadius: 6, padding: 8 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                {title}<span style={{ float: 'right', color: '#888' }}>{s.controls.length}</span>
              </summary>
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {mainControls.map((c) => {
                  const linked = linkedProps.has(c.prop)
                  return (
                    <div key={c.prop} data-linked={linked ? 'true' : undefined}
                      style={linked ? { boxShadow: '0 0 0 1px #8b5cf6', borderRadius: 4, padding: 4 } : undefined}>
                      <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
                        <span>{c.label || c.prop}</span>
                        {c.advanced && <span style={{ fontSize: 8, textTransform: 'uppercase', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.35)', borderRadius: 3, padding: '1px 4px' }}>adv</span>}
                        {modulated[c.prop] && <span style={{ fontSize: 8, textTransform: 'uppercase', color: '#c9b8ff', border: '1px solid rgba(139,92,246,0.35)', borderRadius: 3, padding: '1px 4px' }}>audio</span>}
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
          )
        })}
        {tab !== 'celle' && sections.length === 0 && <div style={{ color: '#888' }}>No section for this tab ({tab}).</div>}
        {tab !== 'celle' && <div style={{ color: '#666', fontSize: 10, marginTop: 8 }}>Default open: {FIRST_OPEN[tab]}</div>}
      </div>
    </aside>
  )
}
