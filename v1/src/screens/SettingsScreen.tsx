import { useState, type ReactNode } from 'react'
import { Kbd, Text } from '../ui/atoms'
import { Segmented, Switch } from '../ui/Controls'
import { Select } from '../ui/Select'
import { NavRail } from '../ui/NavRail'
import { applyThemeSetting } from '../ui/theme'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="group__row">
      <Text className="flex-1">{label}</Text>
      {children}
    </div>
  )
}

export function SettingsScreen() {
  const [theme, setTheme] = useState('Light')
  const [reduced, setReduced] = useState(true)
  const [fps, setFps] = useState(false)
  const [density, setDensity] = useState('Comfortable')
  const [audio, setAudio] = useState('Default system')
  const [units, setUnits] = useState('Cells')

  return (
    <div className="screen">
      <div className="screen__body">
        <NavRail view="expanded" active="settings" />
        <main className="editor-main">
          <header className="editor-head">
            <Text variant="title">Settings</Text>
            <Text variant="caption" tone="muted">
              Preferences are local to this browser.
            </Text>
          </header>
          <div className="flex-1 overflow-auto px-6 pb-6">
            <div className="page">
              <section className="group" aria-label="Appearance">
                <div className="group__head">
                  <Text variant="subtitle">Appearance</Text>
                </div>
                <Row label="Theme">
                  <Segmented value={theme} options={['Light', 'Dark', 'System']} onChange={(value) => { setTheme(value); applyThemeSetting(value) }} label="Theme" />
                </Row>
                <Row label="Reduce motion">
                  <Switch checked={reduced} onChange={setReduced} label="Reduce motion" />
                </Row>
                <Row label="Density">
                  <Select value={density} options={['Comfortable', 'Compact']} onChange={setDensity} width={140} label="Density" />
                </Row>
              </section>

              <section className="group" aria-label="Canvas">
                <div className="group__head">
                  <Text variant="subtitle">Canvas</Text>
                </div>
                <Row label="Audio input">
                  <Select value={audio} options={['Default system', 'MacBook microphone']} onChange={setAudio} width={140} label="Audio input" />
                </Row>
                <Row label="Units">
                  <Select value={units} options={['Cells', 'Pixels']} onChange={setUnits} width={140} label="Units" />
                </Row>
                <Row label="Show FPS readout">
                  <Switch checked={fps} onChange={setFps} label="Show FPS readout" />
                </Row>
              </section>

              <section className="group" aria-label="Account">
                <div className="group__head">
                  <Text variant="subtitle">Account</Text>
                </div>
                <Row label="Storage">
                  <Text variant="caption" tone="muted">
                    Local only — no account
                  </Text>
                </Row>
                <Row label="Keyboard shortcuts">
                  <Text variant="caption" tone="muted">
                    Open sheet
                  </Text>
                  <Kbd>⌘/</Kbd>
                </Row>
              </section>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
