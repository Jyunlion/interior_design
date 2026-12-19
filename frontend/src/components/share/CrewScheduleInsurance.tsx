import { useState } from 'react'
import type { CrewInsuranceInput } from '../../api/types.ts'
import { formatExpiry } from '../../lib/crewInsurance.ts'
import CrewInsuranceForm from '../CrewInsuranceForm.tsx'

type Props = { insurance: CrewInsuranceInput; onSave: (input: CrewInsuranceInput) => Promise<void> }

function CrewScheduleInsurance({ insurance, onSave }: Props) {
  const [saved, setSaved] = useState(false)

  async function save(input: CrewInsuranceInput) {
    await onSave(input)
    setSaved(true)
  }

  return (
    <section className="card stack no-print" aria-label="意外險">
      <h2 className="section-title">意外險</h2>
      <p className="hint">
        {insurance.expiresOn ? `目前登記 ${formatExpiry(insurance.expiresOn)} 到期，續保後請更新。` : '填了之後設計師幫您向大樓管委會報備，不用每次再問。'}
        只需要到期日，不用身分證字號或生日。
      </p>
      <CrewInsuranceForm key={`${insurance.expiresOn}|${insurance.note}`} initial={insurance} submitLabel="儲存意外險" onSave={save} />
      {saved && (
        <p className="notice" role="status">
          已更新，謝謝
        </p>
      )}
    </section>
  )
}

export default CrewScheduleInsurance
