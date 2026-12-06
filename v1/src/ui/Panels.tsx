import { useState } from 'react'
import { Badge, Divider, Kbd, Text } from './atoms'
import { Button } from './Button'
import { Segmented, Switch } from './Controls'
import { SearchField } from './Input'
import { Select } from './Select'
import { Panel } from './Panel'
import { ProjectRow, SettingRow, ShortcutRow } from './Rows'
import { applyThemeSetting } from './theme'

const PROJECTS = [
  { name: 'Poster heart', seed: 0 },
  { name: 'Riso grid', seed: 1 },
  { name: 'Night study', seed: 2 },
  { name: 'Blueprint 12', seed: 3 },
  { name: 'Mint glyph', seed: 0 },
  { name: 'Arrow set', seed: 1 },
  { name: 'Noise plate', seed: 2 },
  { name: 'Grid 9×9', seed: 3 },
]

const SHORTCUTS: Array<{ section: string; rows: Array<{ label: string; keys: string[] }> }> = [
  {
    section: 'Tools',
    rows: [
      { label: 'Select', keys: ['V'] },
      { label: 'Draw', keys: ['B'] },
      { label: 'Erase', keys: ['E'] },
      { label: 'Pan', keys: ['Space'] },
    ],
  },
  {
    section: 'Edit',
    rows: [
      { label: 'Undo', keys: ['⌘Z'] },
      { label: 'Redo', keys: ['Shift', '⌘Z'] },
      { label: 'Save', keys: ['⌘S'] },
      { label: 'Command palette', keys: ['⌘K'] },
    ],
  },
  {
    section: 'View',
    rows: [
      { label: 'Zoom in', keys: ['+'] },
      { label: 'Zoom out', keys: ['−'] },
      { label: 'Fit to screen', keys: ['0'] },
      { label: 'Brush size', keys: ['1–9'] },
    ],
  },
]

const THEMES = ['Light', 'Dark', 'System']
const UNITS = ['Cells', 'Pixels']
const AUDIO_INPUTS = ['Default system', 'MacBook microphone']

export function SettingsPanel({
  theme: controlledTheme,
  units: controlledUnits,
  audioInput: controlledAudioInput,
  reduced: controlledReduced,
  onTheme,
  onUnits,
  onAudioInput,
  onReduced,
  onOpenSettings,
  onClose,
}: {
  theme?: string
  units?: string
  audioInput?: string
  reduced?: boolean
  onTheme?: (value: string) => void
  onUnits?: (value: string) => void
  onAudioInput?: (value: string) => void
  onReduced?: (value: boolean) => void
  onOpenSettings?: () => void
  onClose?: () => void
}) {
  const [innerTheme, setInnerTheme] = useState('Dark')
  const [innerUnits, setInnerUnits] = useState('Cells')
  const [innerAudio, setInnerAudio] = useState(AUDIO_INPUTS[0])
  const [innerReduced, setInnerReduced] = useState(true)
  const theme = controlledTheme ?? innerTheme
  const units = controlledUnits ?? innerUnits
  const audioInput = controlledAudioInput ?? innerAudio
  const reduced = controlledReduced ?? innerReduced
  const setTheme = (value: string) => { setInnerTheme(value); applyThemeSetting(value); onTheme?.(value) }
  const setUnits = (value: string) => { setInnerUnits(value); onUnits?.(value) }
  const setAudioInput = (value: string) => { setInnerAudio(value); onAudioInput?.(value) }
  const setReduced = (value: boolean) => { setInnerReduced(value); onReduced?.(value) }

  return (
    <Panel
      title="Settings"
      width={320}
      height={520}
      onClose={onClose}
      footer={
        <Button full appearance="primary" onClick={onOpenSettings}>
          Open settings
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <Text variant="label" tone="muted">
          Appearance
        </Text>
        <SettingRow label="Theme">
          <Segmented value={theme} options={THEMES} onChange={setTheme} label="Theme" />
        </SettingRow>
        <SettingRow label="Reduce motion">
          <Switch checked={reduced} onChange={setReduced} label="Reduce motion" />
        </SettingRow>
        <Divider />
        <Text variant="label" tone="muted">
          Audio & units
        </Text>
        <SettingRow label="Audio input">
          <Select value={audioInput} options={AUDIO_INPUTS} width={140} label="Audio input" onChange={setAudioInput} />
        </SettingRow>
        <SettingRow label="Units">
          <Select value={units} options={UNITS} width={140} label="Units" onChange={setUnits} />
        </SettingRow>
        <Divider />
        <Text variant="label" tone="muted">
          Account
        </Text>
        <SettingRow label="Storage">
          <Text variant="caption" tone="muted">
            Local only — no account
          </Text>
        </SettingRow>
      </div>
    </Panel>
  )
}

export function ShortcutsPanel({ onClose }: { onClose?: () => void }) {
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase()
  const groups = SHORTCUTS.map((group) => ({
    ...group,
    rows: group.rows.filter((row) => row.label.toLowerCase().includes(query)),
  })).filter((group) => group.rows.length > 0)

  return (
    <Panel
      title="Shortcuts"
      width={360}
      height={760}
      onClose={onClose}
      footClassName="panel__foot--sm"
      footer={
        <Text variant="caption" tone="muted">
          Press ? anytime
        </Text>
      }
    >
      <div className="flex flex-col gap-2">
        <SearchField placeholder="Filter shortcuts" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter shortcuts" />
        {groups.length === 0 ? (
          <Text variant="caption" tone="muted">
            No shortcuts match “{filter.trim()}”.
          </Text>
        ) : (
          <div className="flex flex-col gap-1">
            {groups.map((group, index) => (
              <div key={group.section} className="flex flex-col gap-1">
                {index > 0 ? <Divider /> : null}
                <Text variant="label" tone="muted">
                  {group.section}
                </Text>
                {group.rows.map((row) => (
                  <ShortcutRow key={row.label} label={row.label} keys={row.keys} />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  )
}

export function ProjectsPanel({
  height = 826,
  current: controlledCurrent,
  onSelect,
  onNew,
  onOpenLibrary,
  onClose,
}: {
  height?: number
  current?: string
  onSelect?: (name: string) => void
  onNew?: (name: string) => void
  onOpenLibrary?: () => void
  onClose?: () => void
}) {
  const [items, setItems] = useState(PROJECTS)
  const [innerCurrent, setInnerCurrent] = useState(PROJECTS[0].name)
  const current = controlledCurrent ?? innerCurrent
  const select = (name: string) => {
    setInnerCurrent(name)
    onSelect?.(name)
  }
  const create = () => {
    const name = `Untitled ${items.length + 1}`
    setItems((prev) => [{ name, seed: items.length % 4 }, ...prev])
    select(name)
    onNew?.(name)
  }

  return (
    <Panel
      title="Projects"
      width={300}
      height={height}
      onClose={onClose}
      footer={<Button full onClick={onOpenLibrary}>Open Library</Button>}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Text variant="label" tone="muted" className="flex-1">
            Recent
          </Text>
          <Badge>3</Badge>
        </div>
        {items.slice(0, 3).map((project) => (
          <ProjectRow
            key={project.name}
            name={project.name}
            meta="5×5 · 2m"
            seed={project.seed}
            current={project.name === current}
            onSelect={select}
          />
        ))}
        <Divider />
        <Text variant="label" tone="muted">
          All projects
        </Text>
        {items.slice(3).map((project) => (
          <ProjectRow
            key={project.name}
            name={project.name}
            meta="5×5 · 2m"
            seed={project.seed}
            current={project.name === current}
            onSelect={select}
          />
        ))}
        <div className="pt-2">
          <button type="button" className="flex items-center gap-2" onClick={create} aria-label="New project">
            <Text variant="caption" tone="muted">
              <Kbd>+</Kbd> New project
            </Text>
          </button>
        </div>
      </div>
    </Panel>
  )
}
