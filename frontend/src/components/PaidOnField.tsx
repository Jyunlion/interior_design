import { todayInTaipei } from '../lib/format.ts'

type Props = { value: string; onChange: (value: string) => void }

function PaidOnField({ value, onChange }: Props) {
  return (
    <label className="field">
      <span>付款日</span>
      <input className="input" type="date" max={todayInTaipei()} value={value} onChange={(e) => onChange(e.target.value)} />
      <span className="hint">實際匯款那天</span>
    </label>
  )
}

export default PaidOnField
