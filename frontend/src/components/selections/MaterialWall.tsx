import type { ReactNode, RefObject } from 'react'
import type { MaterialPlace, PlaceGroup, WallGrouping } from '../../lib/materialWall.ts'

const groupings = [
  { key: 'space', label: '依空間' },
  { key: 'trade', label: '依工種' },
] as const

type Props = {
  grid: RefObject<HTMLDivElement | null>
  by: WallGrouping
  groups: PlaceGroup[]
  board: ReactNode
  onGroup: (by: WallGrouping) => void
  renderTile: (place: MaterialPlace) => ReactNode
}

function MaterialWall({ grid, by, groups, board, onGroup, renderTile }: Props) {
  return (
    <div ref={grid} className="material-wall">
      <div className="material-wall__bar">
        <div className="segmented" role="group" aria-label="材料怎麼排">
          {groupings.map(({ key, label }) => (
            <button key={key} type="button" className={`segmented__option${by === key ? ' segmented__option--active' : ''}`} aria-pressed={by === key} onClick={() => onGroup(key)}>
              {label}
            </button>
          ))}
        </div>
        {board}
      </div>
      {groups.map(({ name, places, decided }) => (
        <section key={name} className="material-wall__group" aria-label={name}>
          <h3>
            {name}
            <span className="muted">{decided === places.length ? '都定了' : `定了 ${decided}／${places.length}`}</span>
          </h3>
          <ul>{places.map(renderTile)}</ul>
        </section>
      ))}
    </div>
  )
}

export default MaterialWall
