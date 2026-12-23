import { maxLaborWorkers } from '../../lib/crewLabor.ts'
import CountStepper from '../CountStepper.tsx'

type Props = { workers: number; onChange: (workers: number) => void }

function LaborStepper({ workers, onChange }: Props) {
  return <CountStepper label="出工人數" count={workers} unit="人" max={maxLaborWorkers} fewer="少一人" more="多一人" onChange={onChange} />
}

export default LaborStepper
