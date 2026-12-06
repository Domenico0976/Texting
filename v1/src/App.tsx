import { useState } from 'react'
import { Gallery } from './dev/Gallery'
import { EditorScreen } from './screens/EditorScreen'
import { LibraryScreen } from './screens/LibraryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { Text } from './ui/atoms'
import { cn } from './lib/cn'

type View = 'gallery' | 'editor' | 'library' | 'settings'

const VIEWS: Array<{ id: View; label: string }> = [
  { id: 'gallery', label: 'Gallery' },
  { id: 'editor', label: 'Editor' },
  { id: 'library', label: 'Library' },
  { id: 'settings', label: 'Settings' },
]

export function App() {
  const [view, setView] = useState<View>('gallery')

  return (
    <div className="app">
      <div className="devbar">
        <Text variant="caption" tone="muted">
          V1 dev
        </Text>
        <div className="flex items-center gap-1">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cn('devbar__btn', view === item.id && 'devbar__btn--active')}
              aria-pressed={view === item.id}
              onClick={() => setView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className={view === 'editor' ? 'appview' : 'appview appview--scroll'}>
        {view === 'gallery' ? <Gallery /> : null}
        {view === 'editor' ? <EditorScreen /> : null}
        {view === 'library' ? <LibraryScreen /> : null}
        {view === 'settings' ? <SettingsScreen /> : null}
      </div>
    </div>
  )
}
