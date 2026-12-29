import { besidePeriod, type PeriodChoice } from '../lib/reportPeriods.ts'
import '../styles/period-stepper.css'

type Props = { label: string; unit: string; value: string; newestFirst: PeriodChoice[]; onChange: (value: string) => void }

type StepProps = { sign: string; name: string; to?: PeriodChoice; onChange: (value: string) => void }

function Step({ sign, name, to, onChange }: StepProps) {
  return (
    <button type="button" className="period-stepper__step" aria-label={to ? `${name}：${to.label}` : name} disabled={!to} onClick={() => to && onChange(to.value)}>
      <span aria-hidden="true">{sign}</span>
    </button>
  )
}

function PeriodStepper({ label, unit, value, newestFirst, onChange }: Props) {
  const { earlier, later } = besidePeriod(newestFirst, value)
  return (
    <div className="period-stepper no-print">
      <Step sign="‹" name={`上一${unit}`} to={earlier} onChange={onChange} />
      <span className="period-stepper__shown">
        <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
          {newestFirst.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </span>
      <Step sign="›" name={`下一${unit}`} to={later} onChange={onChange} />
      <span className="visually-hidden" aria-live="polite">
        {newestFirst.find((choice) => choice.value === value)?.label}
      </span>
    </div>
  )
}

export default PeriodStepper
