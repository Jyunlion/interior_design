import { returnDayPicks } from '../../lib/borrowedSamples.ts'
import { formatShortDate } from '../../lib/format.ts'

type Props = { label: string; value: string; from: string; onChange: (day: string) => void }

function ReturnDayField({ label, value, from, onChange }: Props) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="chip-row" role="group" aria-label={`${label}快選`}>
        {returnDayPicks(from).map(({ label: pick, on }) => (
          <button key={pick} type="button" className={`chip-link${value === on ? ' chip-link--active' : ''}`} aria-pressed={value === on} onClick={() => onChange(on)}>
            {pick} {formatShortDate(on)}
          </button>
        ))}
      </div>
      <input className="input" type="date" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

export default ReturnDayField
