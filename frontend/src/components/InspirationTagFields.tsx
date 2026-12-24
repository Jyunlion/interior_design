import { styleOptions } from '../lib/intakeLifestyle.ts'
import { inspirationRooms } from '../lib/inspirations.ts'

type Tags = { room: string; styles: string[] }

type Props = {
  tags: Tags
  onChange: (tags: Tags) => void
}

function InspirationTagFields({ tags: { room, styles }, onChange }: Props) {
  return (
    <>
      <div className="stack inspiration-tags">
        <h2>空間</h2>
        <div className="chip-row" role="group" aria-label="空間">
          {inspirationRooms.map(({ key, label }) => (
            <button key={key} type="button" className={`chip-link${room === key ? ' chip-link--active' : ''}`} aria-pressed={room === key} onClick={() => onChange({ room: room === key ? '' : key, styles })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="stack inspiration-tags">
        <h2>風格</h2>
        <div className="chip-row" role="group" aria-label="風格">
          {styleOptions.map(({ key, label }) => {
            const active = styles.includes(key)
            return (
              <button
                key={key}
                type="button"
                className={`chip-link${active ? ' chip-link--active' : ''}`}
                aria-pressed={active}
                onClick={() => onChange({ room, styles: active ? styles.filter((style) => style !== key) : [...styles, key] })}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

export default InspirationTagFields
