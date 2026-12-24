import { maxHousehold } from '../lib/intakeLifestyle.ts'

function PeopleStepper({ label, count, onChange }: { label: string; count: number; onChange: (count: number) => void }) {
  return (
    <div className="intake-count" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" className="button button--secondary" aria-label={`${label}少一位`} disabled={count <= 0} onClick={() => onChange(count - 1)}>
        －
      </button>
      <output aria-live="polite">{count}</output>
      <button type="button" className="button button--secondary" aria-label={`${label}多一位`} disabled={count >= maxHousehold} onClick={() => onChange(count + 1)}>
        ＋
      </button>
    </div>
  )
}

export default PeopleStepper
