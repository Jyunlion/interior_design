import { maxLaborWorkers } from '../../lib/crewLabor.ts'

type Props = { workers: number; onChange: (workers: number) => void }

function LaborStepper({ workers, onChange }: Props) {
  return (
    <div className="crew-labor__stepper" role="group" aria-label="出工人數">
      <button type="button" className="button button--secondary" aria-label="少一人" disabled={workers <= 1} onClick={() => onChange(workers - 1)}>
        －
      </button>
      <output className="crew-labor__count" aria-live="polite">
        {workers} 人
      </output>
      <button type="button" className="button button--secondary" aria-label="多一人" disabled={workers >= maxLaborWorkers} onClick={() => onChange(workers + 1)}>
        ＋
      </button>
    </div>
  )
}

export default LaborStepper
