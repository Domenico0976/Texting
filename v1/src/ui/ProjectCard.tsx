import { IconButton } from './Button'
import { Text } from './atoms'
import { THUMB_SEEDS } from './Rows'

export function ProjectCard({
  name,
  meta,
  seed = 0,
}: {
  name: string
  meta: string
  seed?: number
}) {
  const cells = THUMB_SEEDS[seed % THUMB_SEEDS.length]
  return (
    <article className="card">
      <button type="button" className="card__thumb" aria-label={`Open ${name}`}>
        <span className="card__pattern" aria-hidden>
          {cells.map((on, index) => (
            <span key={index} className={on ? 'card__cell card__cell--ink' : 'card__cell'} />
          ))}
        </span>
      </button>
      <div className="card__meta">
        <Text className="flex-1 truncate">{name}</Text>
        <IconButton icon="more-horizontal" label={`More actions for ${name}`} />
      </div>
      <Text variant="caption" tone="muted">
        {meta}
      </Text>
    </article>
  )
}
