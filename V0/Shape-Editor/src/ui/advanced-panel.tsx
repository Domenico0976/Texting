// advanced-panel.tsx — T92: on-demand advanced inspector panel, at most one open.
import { ADVANCED_PANEL_TITLES, type AdvancedPanelId } from '../lib/advanced-panels'
import { renderControl, ModulationDiamond, type Control, type ModulatedProp } from '../controls-ui'

type Props = {
  panelId: AdvancedPanelId
  open: boolean
  controls: readonly Control[]
  values: Record<string, any>
  set: (prop: string, value: any) => void
  modulated?: Record<string, ModulatedProp>
  onToggle: () => void
  onClose: () => void
}

const buttonStyle = {
  background: '#2a2238', color: '#d8ccff', border: '1px solid rgba(139,92,246,0.35)',
  borderRadius: 3, padding: '3px 8px', cursor: 'pointer', fontSize: 11,
} as const

const panelStyle = {
  marginTop: 6, border: '1px solid rgba(139,92,246,0.45)', borderRadius: 6,
  padding: 8, background: '#15121d',
} as const

const badgeStyle = {
  fontSize: 8, textTransform: 'uppercase', letterSpacing: 0.5, color: '#d8ccff',
  border: '1px solid rgba(139,92,246,0.45)', borderRadius: 3, padding: '1px 4px',
} as const

const closeStyle = {
  background: 'transparent', color: '#aaa', border: 'none', cursor: 'pointer', fontSize: 14,
} as const

export default function AdvancedPanel({ panelId, open, controls, values, set, modulated, onToggle, onClose }: Props) {
  const title = ADVANCED_PANEL_TITLES[panelId]
  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" aria-expanded={open} data-advanced-toggle={panelId} onClick={onToggle} style={buttonStyle}>
          {open ? 'Hide' : 'Open'} {title}
        </button>
        {open && <button type="button" onClick={onClose} style={buttonStyle}>Close</button>}
      </div>
      {open && (
        <section data-advanced-panel={panelId} role="region" aria-label={title} style={panelStyle}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <strong style={{ flex: 1 }}>{title}</strong>
            <span style={badgeStyle}>advanced</span>
            <button type="button" aria-label={`Close ${title}`} onClick={onClose} style={closeStyle}>×</button>
          </header>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {controls.length ? controls.map((control) => (
              <div key={control.prop}>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
                  <span>{control.label || control.prop}</span>
                  {modulated?.[control.prop] && (
                    <ModulationDiamond title={`Modulated by ${modulated?.[control.prop]?.source}`} />
                  )}
                </label>
                {renderControl(control, values[control.prop], (value) => set(control.prop, value), modulated?.[control.prop])}
              </div>
            )) : <div style={{ color: '#888' }}>No advanced control active for the current state.</div>}
          </div>
          <div style={{ color: '#888', fontSize: 10, marginTop: 8 }}>
            The knob stays in the property row: this panel does not repeat it.
          </div>
        </section>
      )}
    </div>
  )
}
