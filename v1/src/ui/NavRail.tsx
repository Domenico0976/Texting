import { cn } from '../lib/cn'
import { Icon, type IconName } from './Icon'
import { Text } from './atoms'
import { MiniThumb } from './Rows'

export type RailActive = 'editor' | 'library' | 'community' | 'settings' | 'shortcuts'

const NAV: Array<{ id: RailActive; label: string; icon: IconName }> = [
  { id: 'editor', label: 'Editor', icon: 'layout-grid' },
  { id: 'library', label: 'Library', icon: 'library' },
  { id: 'community', label: 'Community', icon: 'users' },
]

const FOOT: Array<{ id: RailActive; label: string; icon: IconName }> = [
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'shortcuts', label: 'Shortcuts', icon: 'keyboard' },
]

export function NavRail({
  view = 'expanded',
  active = 'editor',
  recents = [
    { name: 'Poster heart', seed: 0 },
    { name: 'Riso grid', seed: 1 },
    { name: 'Night study', seed: 2 },
  ],
  className,
}: {
  view?: 'compact' | 'expanded'
  active?: RailActive | null
  recents?: Array<{ name: string; seed: number }>
  className?: string
}) {
  const compact = view === 'compact'
  return (
    <nav className={cn('rail', compact ? 'rail--compact' : 'rail--expanded', className)} aria-label="Main">
      <button
        type="button"
        className="rail__brand"
        title="Projects"
        aria-label={compact ? 'Projects' : undefined}
      >
        <span className="rail__mark">T</span>
        {!compact ? (
          <>
            <Text variant="title" className="flex-1 text-left">
              Texting
            </Text>
            <Icon name="chevron-down" size={16} />
          </>
        ) : null}
      </button>

      {!compact ? <div className="h-6" /> : <div className="h-5" />}

      <div className="rail__nav">
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            className="rail__item"
            aria-current={active === item.id ? 'page' : undefined}
            title={compact ? item.label : undefined}
          >
            <Icon name={item.icon} size={compact ? 24 : 20} />
            {!compact ? <Text>{item.label}</Text> : <span className="sr-only">{item.label}</span>}
          </button>
        ))}
      </div>

      {!compact ? <div className="h-6" /> : <div className="h-5" />}
      <div className="rail__divider" />
      {!compact ? <div className="h-6" /> : <div className="h-5" />}

      <div className="rail__recent" aria-label="Recent projects">
        {recents.slice(0, 3).map((project) => (
          <button key={project.name} type="button" className="rail__recent-item" title={project.name}>
            <MiniThumb seed={project.seed} size={compact ? 28 : 24} />
            {!compact ? (
              <Text tone="muted" className="truncate">
                {project.name}
              </Text>
            ) : (
              <span className="sr-only">{project.name}</span>
            )}
          </button>
        ))}
      </div>

      <div className="rail__spacer" />

      <div className="rail__nav">
        {FOOT.map((item) => (
          <button
            key={item.id}
            type="button"
            className="rail__item"
            aria-current={active === item.id ? 'page' : undefined}
            title={compact ? item.label : undefined}
          >
            <Icon name={item.icon} size={compact ? 24 : 20} />
            {!compact ? <Text tone="muted">{item.label}</Text> : <span className="sr-only">{item.label}</span>}
          </button>
        ))}
      </div>
    </nav>
  )
}
