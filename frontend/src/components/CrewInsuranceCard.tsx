import { useState } from 'react'
import type { CrewContact, CrewInsuranceInput } from '../api/types.ts'
import { insuranceSourceLine, insuranceStatus, insuranceStatusLabel } from '../lib/crewInsurance.ts'
import { fullDate } from '../lib/dateText.ts'
import { todayInTaipei } from '../lib/format.ts'
import CrewInsuranceForm from './CrewInsuranceForm.tsx'
import '../styles/crew-book.css'
import { crewsApi } from '../api/crews.ts'

type Props = { contact: CrewContact; onSaved: () => void }

const emptyInsurance = { expiresOn: '', note: '', updatedAt: null, updatedBy: '' } as const

function CrewInsuranceCard({ contact, onSaved }: Props) {
  const [editing, setEditing] = useState(false)
  const insurance = contact.insurance ?? emptyInsurance
  const label = insuranceStatusLabel(insuranceStatus(insurance.expiresOn, todayInTaipei()))
  const source = insuranceSourceLine(insurance)

  async function save(input: CrewInsuranceInput) {
    await crewsApi.setCrewInsurance(contact.id, input)
    setEditing(false)
    onSaved()
  }

  return (
    <section className="crew-insurance" aria-label="意外險">
      {editing ? (
        <>
          <h3>意外險</h3>
          <CrewInsuranceForm initial={insurance} submitLabel="儲存" onSave={save} onCancel={() => setEditing(false)} />
        </>
      ) : (
        <div className="crew-insurance__line">
          <h3>意外險</h3>
          <p>
            {insurance.expiresOn ? `${fullDate(insurance.expiresOn)} 到期` : '還沒填'} {label && <span className={`badge ${label.badge}`}>{label.text}</span>}
          </p>
          <button type="button" className="button button--quiet button--small" onClick={() => setEditing(true)}>
            {insurance.expiresOn ? '編輯' : '填寫'}
          </button>
          {(insurance.note || source) && (
            <p className="crew-insurance__source">
              {insurance.note && <span>{insurance.note}</span>} {source && <span>{source}</span>}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

export default CrewInsuranceCard
