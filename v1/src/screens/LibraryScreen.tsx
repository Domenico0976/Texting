import { useState } from 'react'
import { Text } from '../ui/atoms'
import { Button } from '../ui/Button'
import { SearchField } from '../ui/Input'
import { ProjectCard } from '../ui/ProjectCard'
import { NavRail } from '../ui/NavRail'
import { Icon } from '../ui/Icon'

const PROJECTS = [
  { name: 'Poster heart', seed: 0, meta: '5×5 · 2m' },
  { name: 'Riso grid', seed: 1, meta: '5×5 · 2m' },
  { name: 'Night study', seed: 2, meta: '5×5 · 2m' },
  { name: 'Blueprint 12', seed: 3, meta: '5×5 · 2m' },
  { name: 'Mint glyph', seed: 0, meta: '5×5 · 2m' },
  { name: 'Arrow set', seed: 1, meta: '5×5 · 2m' },
  { name: 'Noise plate', seed: 2, meta: '5×5 · 2m' },
  { name: 'Grid 9×9', seed: 3, meta: '5×5 · 2m' },
]

export function LibraryScreen() {
  const [query, setQuery] = useState('')
  const shown = PROJECTS.filter((project) => project.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="screen">
      <div className="screen__body">
        <NavRail view="expanded" active="library" />
        <main className="editor-main">
          <header className="editor-head">
            <Text variant="title">Library</Text>
            <Text variant="caption" tone="muted">
              {shown.length} projects · local only
            </Text>
            <div className="ml-auto flex items-center gap-2">
              <div style={{ width: 240 }}>
                <SearchField
                  placeholder="Search projects"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  kbd="⌘K"
                />
              </div>
              <Button iconLeft={<Icon name="plus" size={16} />}>New project</Button>
            </div>
          </header>
          <div className="flex-1 overflow-auto px-6 py-6">
            <div style={{ width: 1120 }} className="mx-auto">
              <div className="cards">
                {shown.map((project) => (
                  <ProjectCard key={project.name} name={project.name} meta={project.meta} seed={project.seed} />
                ))}
              </div>
              {shown.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-16">
                  <Text variant="subtitle">No projects found</Text>
                  <Text variant="caption" tone="muted">
                    Try another name, or start a new grid.
                  </Text>
                </div>
              ) : null}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
