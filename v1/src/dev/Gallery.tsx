import { useEffect, useState, type ReactNode } from 'react'
import { Button, IconButton } from '../ui/Button'
import { Input, SearchField } from '../ui/Input'
import { Select } from '../ui/Select'
import { Checkbox, DegreeInput, NumberInput, RangeSlider, Segmented, Slider, Switch, Tabs } from '../ui/Controls'
import { Badge, Divider, Dot, Kbd, ModulationDiamond, Skeleton, Spinner, Text } from '../ui/atoms'
import { Icon, type IconName } from '../ui/Icon'
import { InspectorRow, ProjectRow, SettingRow, ShortcutRow } from '../ui/Rows'
import { NavRail } from '../ui/NavRail'
import { SettingsPanel, ShortcutsPanel, ProjectsPanel } from '../ui/Panels'
import { Toolbar, type ToolId } from '../ui/Toolbar'
import { CellInfoBar } from '../ui/CellInfoBar'
import { RadiusControl } from '../ui/RadiusControl'
import { AudioTargetCard } from '../ui/AudioTargetCard'
import { Tooltip } from '../ui/Tooltip'
import { Inspector } from '../ui/Inspector'
import { PanelsGallery } from './GalleryPanels'
import { ReactivityPrototype } from './ReactivityPrototype'
import { ElementTransformProbe } from './ElementTransformProbe'
import { CellOverrideProbe } from './CellOverrideProbe'

const COLORS = [
  'bg',
  'card',
  'popover',
  'secondary',
  'muted',
  'muted-fg',
  'fg',
  'primary',
  'primary-fg',
  'accent',
  'destructive',
  'border',
  'input',
  'ring',
  'selection',
  'sidebar',
  'canvas-backdrop',
]

const ICONS: IconName[] = [
  'layout-grid',
  'grid-3x3',
  'image',
  'library',
  'heart',
  'users',
  'settings',
  'keyboard',
  'search',
  'chevron-down',
  'x',
  'plus',
  'minus',
  'play',
  'pause',
  'download',
  'upload',
  'more-horizontal',
  'undo-2',
  'redo-2',
  'pencil',
  'eraser',
  'mouse-pointer-2',
  'layers',
  'panel-left',
  'repeat',
  'volume-2',
  'music',
]

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="g-section">
      <header className="mb-4 flex items-baseline justify-between gap-4">
        <Text variant="title">{title}</Text>
        {note ? (
          <Text variant="caption" tone="muted">
            {note}
          </Text>
        ) : null}
      </header>
      {children}
    </section>
  )
}

export function Gallery() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [switchOn, setSwitchOn] = useState(true)
  const [checkA, setCheckA] = useState(true)
  const [checkB, setCheckB] = useState(false)
  const [seg, setSeg] = useState('Shape')
  const [slider, setSlider] = useState(32)
  const [uni, setUni] = useState(0.35)
  const [bi, setBi] = useState(-0.2)
  const [span, setSpan] = useState<[number, number]>([0.2, 0.8])
  const [num, setNum] = useState(15)
  const [deg, setDeg] = useState(0)
  const [weight, setWeight] = useState(0.6)
  const [corners, setCorners] = useState<[number, number, number, number]>([2, 4, 6, 8])
  const [anchored, setAnchored] = useState(true)
  const [activeCorner, setActiveCorner] = useState<0 | 1 | 2 | 3>(0)
  const [meterLevel, setMeterLevel] = useState(0.45)
  const [tab, setTab] = useState('Look')
  const [select, setSelect] = useState('Default system')
  const [tabFocus, setTabFocus] = useState(0)
  const [tool, setTool] = useState<ToolId>('draw')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    const anchor = window.location.hash === '#as-09' ? 'as-09' : window.location.hash === '#as-08' ? 'as-08' : window.location.hash === '#as-07' ? 'as-07' : null
    if (!anchor) return
    requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }))
  }, [])

  return (
    <div className="min-h-full" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
      <header
        className="sticky top-0 z-20 flex items-center gap-4 border-b px-6 py-4"
        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
      >
        <div className="min-w-0 flex-1">
          <Text variant="heading">Fragment V1 — design layer check</Text>
          <Text variant="caption" tone="muted">
            Foundations + atoms + components + panels batch. Baseline 0.87.1 · Check C
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <Text variant="caption" tone="muted">
            Theme
          </Text>
          <Segmented
            value={theme === 'dark' ? 'Dark' : 'Light'}
            options={['Dark', 'Light']}
            onChange={(value) => setTheme(value === 'Dark' ? 'dark' : 'light')}
            label="Theme"
          />
        </div>
      </header>

      <main className="mx-auto flex max-w-[1200px] flex-col gap-4 px-6 py-6">
        <Section title="Foundations — color" note="semantic tokens, dark / light">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {COLORS.map((name) => (
              <div key={name} className="flex items-center gap-2">
                <span
                  className="g-swatch"
                  style={{ background: `var(--${name})`, width: 44, flex: 'none' }}
                />
                <span className="min-w-0">
                  <Text variant="value" className="truncate block">
                    {name}
                  </Text>
                  <Text variant="caption" tone="muted" className="truncate block">
                    --{name}
                  </Text>
                </span>
              </div>
            ))}
          </div>
        </Section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Foundations — type" note="Inter, 8 styles">
            <div className="flex flex-col gap-2">
              <Text variant="heading">Heading 20/28</Text>
              <Text variant="title">Title 15/22</Text>
              <Text variant="subtitle">Subtitle 13/20</Text>
              <Text variant="body">Body 13/20 — draw a glyph, bind a parameter, export.</Text>
              <Text variant="value">Value 12/16 · 04 · 128.5</Text>
              <Text variant="label">Label 11/16 uppercase</Text>
              <Text variant="caption">Caption 10/14 — secondary line</Text>
              <Text variant="mono">mono 12/18 — glyph.reference.cell.3-5</Text>
            </div>
          </Section>

          <Section title="Foundations — space, radius, elevation" note="4px base">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end gap-2">
                {[2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64].map((space) => (
                  <div key={space} className="flex flex-col items-center gap-1">
                    <span style={{ width: space, height: 20, background: 'var(--selection-solid)', borderRadius: 2 }} />
                    <Text variant="caption" tone="muted">
                      {space}
                    </Text>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-end gap-3">
                {[4, 6, 8, 10, 12, 999].map((radius) => (
                  <div key={radius} className="flex flex-col items-center gap-1">
                    <span
                      style={{
                        width: 44,
                        height: 32,
                        background: 'var(--secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: radius,
                      }}
                    />
                    <Text variant="caption" tone="muted">
                      {radius}
                    </Text>
                  </div>
                ))}
              </div>
              <div className="flex gap-3">
                <div className="p-3" style={{ background: 'var(--popover)', boxShadow: 'var(--shadow-popover)', borderRadius: 10 }}>
                  <Text variant="caption">popover</Text>
                </div>
                <div className="p-3" style={{ background: 'var(--popover)', boxShadow: 'var(--shadow-dialog)', borderRadius: 10 }}>
                  <Text variant="caption">dialog</Text>
                </div>
              </div>
            </div>
          </Section>
        </div>

        <Section title="Atoms — icons, Kbd, Badge, loader" note="lucide, 24 grid, stroke 1.5">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {ICONS.map((name) => (
                <span key={name} title={name} className="flex h-8 w-8 items-center justify-center rounded-md" style={{ background: 'var(--secondary)' }}>
                  <Icon name={name} size={16} />
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Kbd>⌘K</Kbd>
              <Kbd>Shift</Kbd>
              <Kbd>Esc</Kbd>
              <Badge>Neutral</Badge>
              <Badge tone="accent">Reactive</Badge>
              <Badge tone="destructive">Error</Badge>
              <span className="flex items-center gap-2">
                <Spinner size={14} />
                <Spinner size={16} />
                <Spinner size={20} />
              </span>
              <span className="flex items-center gap-2">
                <Dot />
                <Skeleton w={80} h={12} />
              </span>
            </div>
          </div>
        </Section>

        <Section title="Components — Button" note="5 appearances · states · 32 high">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button>Primary</Button>
              <Button appearance="secondary">Secondary</Button>
              <Button appearance="outline">Outline</Button>
              <Button appearance="ghost">Ghost</Button>
              <Button appearance="destructive">Destructive</Button>
              <Button appearance="secondary" iconLeft={<Icon name="plus" size={16} />}>
                New project
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled>Disabled</Button>
              <Button loading>Loading</Button>
              <Button size="sm">Small</Button>
              <Button appearance="outline" iconRight={<Icon name="chevron-down" size={16} />}>
                With chevron
              </Button>
              <div className="flex gap-1">
                <IconButton icon="undo-2" label="Undo" />
                <IconButton icon="redo-2" label="Redo" />
                <IconButton icon="settings" label="Settings" active />
                <IconButton icon="more-horizontal" label="More" solid />
                <IconButton icon="x" label="Close" disabled />
              </div>
            </div>
            <div style={{ width: 260 }}>
              <Button full>Full width — Open settings</Button>
            </div>
          </div>
        </Section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Components — fields" note="input 32 · select 28">
            <div className="flex flex-col gap-3">
              <Input placeholder="Project name" defaultValue="Night study" />
              <Input placeholder="Search" iconLeft={<Icon name="search" size={16} />} />
              <SearchField placeholder="Search projects" kbd="⌘K" />
              <Input invalid defaultValue="not a valid value" />
              <div className="flex items-center gap-3">
                <Select
                  value={select}
                  options={['Default system', 'MacBook microphone', 'Stereo mix']}
                  onChange={setSelect}
                  label="Audio input"
                />
                <Text variant="caption" tone="muted">
                  {select}
                </Text>
              </div>
            </div>
          </Section>

          <Section title="Components — controls" note="switch · checkbox · segmented · slider">
            <div className="flex flex-col gap-4">
              <SettingRow label="Reduce motion">
                <Switch checked={switchOn} onChange={setSwitchOn} label="Reduce motion" />
              </SettingRow>
              <div className="flex items-center gap-4">
                <Checkbox checked={checkA} onChange={setCheckA} label="Snap to grid" />
                <Checkbox checked={checkB} onChange={setCheckB} label="Show ghost" />
                <Checkbox checked={false} indeterminate label="Partial" />
                <Checkbox checked disabled label="Disabled" />
              </div>
              <Segmented value={seg} options={['Shape', 'Cells', 'Grid']} onChange={setSeg} label="Target" />
              <div className="flex items-center gap-3">
                <Slider value={slider} onChange={setSlider} label="Sensitivity" unit="%" />
                <ModulationDiamond />
              </div>
              <Tabs value={tab} items={['Look', 'Grid', 'Motion', 'Audio']} onChange={setTab} />
              <Text variant="caption" tone="muted">
                active: {seg} · tab: {tab} · slider: {slider}
              </Text>
            </div>
          </Section>

          <Section title="Components — parameter controls" note="range logic · slider · span · number · degree · radius">
            <div className="flex flex-col gap-4">
              <Slider value={uni} min={0} max={1} step={0.01} onChange={setUni} label="0 to n" width="fill" />
              <Slider value={bi} min={-1} max={1} step={0.01} onChange={setBi} label="-n to n" width="fill" />
              <RangeSlider lo={span[0]} hi={span[1]} min={0} max={1} step={0.01} onChange={setSpan} label="Range" />
              <NumberInput value={num} min={1} max={30} step={1} onChange={setNum} label="Tilt limit" width="fill" />
              <DegreeInput value={deg} min={-180} max={180} step={1} onChange={setDeg} label="Rotate" />
              <DegreeInput value={weight} min={0} max={1} step={0.01} unit="" onChange={setWeight} label="Opacity" />
              <RadiusControl
                value={corners}
                max={8}
                onChange={(values) => setCorners([...values] as [number, number, number, number])}
                anchored={anchored}
                onAnchoredChange={setAnchored}
                active={activeCorner}
                onActiveChange={setActiveCorner}
              />
              <Text variant="caption" tone="muted">
                0..n {uni.toFixed(2)} · -n..n {bi.toFixed(2)} · span {span[0].toFixed(2)}-{span[1].toFixed(2)} · number {num} · deg {deg}° · weight {weight.toFixed(2)} · corners {corners.join('/')} {anchored ? 'linked' : 'independent'}
              </Text>
            </div>
          </Section>

          <Section title="Components — audio target card" note="ReactTo target · cell chips · live level meter">
            <div className="flex flex-col gap-4">
              <Slider value={meterLevel} min={0} max={1} step={0.01} onChange={setMeterLevel} label="Demo level" width="fill" />
              <AudioTargetCard
                target="cell.rotation"
                cells={[{ x: 2, y: 2 }, { x: 1, y: 1 }, { x: 3, y: 0 }]}
                level={meterLevel}
                depth={0.42}
              />
              <AudioTargetCard target="element.scale" cells={[]} level={0.9} depth={-0.3} />
            </div>
          </Section>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Components — rows" note="inspector 28 · setting 36 · shortcut 28 · project 48">
            <div className="flex flex-col gap-4">
              <InspectorRow label="Scale" modulated hint="Audio target">
                <Slider value={0.4} min={0} max={1} step={0.01} onChange={() => undefined} label="Scale" width="fill" />
              </InspectorRow>
              <InspectorRow label="Offset X">
                <span className="t-value">04</span>
                <Kbd>⌘</Kbd>
              </InspectorRow>
              <Divider />
              <SettingRow label="Theme">
                <Segmented value={theme === 'dark' ? 'Dark' : 'Light'} options={['Light', 'Dark', 'System']} onChange={() => undefined} />
              </SettingRow>
              <SettingRow label="Units">
                <Select value="Cells" options={['Cells', 'Pixels']} width={120} label="Units" />
              </SettingRow>
              <Divider />
              <ShortcutRow label="Command palette" keys={['⌘', 'K']} />
              <ShortcutRow label="Redo" keys={['Shift', '⌘', 'Z']} />
              <Divider />
              <div className="flex flex-col gap-1">
                <ProjectRow name="Poster heart" meta="5×5 · 2m" seed={0} />
                <ProjectRow name="Riso grid" meta="5×5 · 2m" seed={1} state="hover" />
                <ProjectRow name="Night study" meta="5×5 · 2m" seed={2} state="focus" current />
              </div>
            </div>
          </Section>

          <Section title="Organisms — Panels" note="Settings 320×520 · Shortcuts 360×760 · Projects 300 wide">
            <div className="flex flex-wrap items-start gap-6">
              <SettingsPanel
                theme={theme === 'dark' ? 'Dark' : 'Light'}
                onTheme={(value) => setTheme(value === 'Light' ? 'light' : value === 'Dark' ? 'dark' : (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'))}
              />
              <ShortcutsPanel />
              <ProjectsPanel height={826} />
            </div>
          </Section>
        </div>

        <Section title="Organisms — NavRail" note="compact 56 · expanded 240 · recent 3">
          <div className="flex flex-wrap items-start gap-4">
            <div
              className="overflow-hidden rounded-lg border"
              style={{ height: 520, width: 'fit-content', borderColor: 'var(--border)', background: 'var(--canvas-backdrop)' }}
            >
              <NavRail view="compact" active="editor" />
            </div>
            <div
              className="overflow-hidden rounded-lg border"
              style={{ height: 520, width: 'fit-content', borderColor: 'var(--border)', background: 'var(--canvas-backdrop)' }}
            >
              <NavRail view="expanded" active="library" />
            </div>
          </div>
        </Section>

        <Section title="Organisms — Toolbar + Tooltip" note="48 wide · collapsed/expanded · hover label">
          <div className="flex flex-wrap items-start gap-8">
            <div className="flex flex-col items-center gap-2">
              <Text variant="caption" tone="muted">
                Collapsed
              </Text>
              <Toolbar tool={tool} />
            </div>
            <div className="flex flex-col items-center gap-2">
              <Text variant="caption" tone="muted">
                Cell bar (picking / cells mode)
              </Text>
              <CellInfoBar
                title="Cell edits"
                cells={[{ x: 2, y: 3 }, { x: 3, y: 3 }, { x: 2, y: 4 }]}
                cellNames={{ '2:3': 'Lead' }}
                confirmLabel="Confirm edits"
                onConfirm={() => {}}
                onCancel={() => {}}
              />
            </div>
            <div className="flex flex-col items-start gap-2">
              <Text variant="caption" tone="muted">
                Tooltip (hover / focus)
              </Text>
              <div className="flex items-center gap-3">
                <Tooltip label="Right label">
                  <Button appearance="outline">Hover right</Button>
                </Tooltip>
                <Tooltip label="Top label" side="top">
                  <Button appearance="secondary">Hover top</Button>
                </Tooltip>
              </div>
            </div>
            <div className="flex flex-col items-start gap-2">
              <Text variant="caption" tone="muted">
                Active tool
              </Text>
              <Text variant="value">{tool}</Text>
            </div>
          </div>
        </Section>

        <Section title="Organisms — Inspector" note="panel 264 + rail 48 = 312 · foot 56">
          <div
            className="overflow-hidden rounded-lg border"
            style={{ width: 'fit-content', borderColor: 'var(--border)', background: 'var(--canvas-backdrop)' }}
          >
            <Inspector height={620} canvasTool="draw" />
          </div>
        </Section>

        <PanelsGallery />

        <div id="as-07">
          <Section title="AS-07 — Reactivity panel per source" note="prototype · mock data · gallery only">
            <ReactivityPrototype />
          </Section>
        </div>

        <div id="as-08">
          <Section title="AS-08 — Element transform slice" note="real renderer · mock onsets · grid untouched">
            <ElementTransformProbe />
          </Section>
        </div>

        <div id="as-09">
          <Section title="AS-09 — Cell override slice" note="real renderer · element moves · centre cell stays at base">
            <CellOverrideProbe />
          </Section>
        </div>

        <Section title="Check B — what to verify" note="components approved; organisms batch 1">
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            <li>
              <Text>Dark and light: every swatch resolves; text never uses `selection`.</Text>
            </li>
            <li>
              <Text>Tab order follows reading order; every control shows the 2px violet ring.</Text>
            </li>
            <li>
              <Text>Targets: 32 buttons/fields, 24 rows, 40 rail slots. No control below 24.</Text>
            </li>
            <li>
              <Text>No overflow at 1440; panel body scrolls, footer stays anchored.</Text>
            </li>
            <li>
              <Text>Icons match labels: Settings uses the Look icon (image), not a gear.</Text>
            </li>
          </ol>
          <div className="mt-3 flex items-center gap-2">
            <Text variant="caption" tone="muted">
              Gallery keyboard focus test:
            </Text>
            <button
              type="button"
              className="btn btn--outline"
              onClick={() => setTabFocus((v) => (v + 1) % 3)}
            >
              Focus step {tabFocus + 1}/3
            </button>
          </div>
        </Section>
      </main>
    </div>
  )
}
