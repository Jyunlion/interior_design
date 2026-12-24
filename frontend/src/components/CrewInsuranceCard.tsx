import { useState } from 'react'
import { api } from '../api/client.ts'
import type { CrewContact, CrewInsuranceInput } from '../api/types.ts'
import { insuranceSourceLine, insuranceStatus, insuranceStatusLabel } from '../lib/crewInsurance.ts'
import { fullDate } from '../lib/dateText.ts'
import { todayInTaipei } from '../lib/format.ts'
import CrewInsuranceForm from './CrewInsuranceForm.tsx'

type Props = { contact: CrewContact; onSaved: () => void }

const emptyInsurance = { expiresOn: '', note: '', updatedAt: null, updatedBy: '' } as const

function CrewInsuranceCard({ contact, onSaved }: Props) {
  const [editing, setEditing] = useState(false)
  const insurance = contact.insurance ?? emptyInsurance
  const label = insuranceStatusLabel(insuranceStatus(insurance.expiresOn, todayInTaipei()))
  const source = insuranceSourceLine(insurance)

  async function save(input: CrewInsuranceInput) {
    await api.setCrewInsurance(contact.id, input)
    setEditing(false)
    onSaved()
  }

  return (
    <section className="card stack" aria-label="意外險">
      <h2 className="section-title">意外險</h2>
      {editing ? (
        <CrewInsuranceForm initial={insurance} submitLabel="儲存" onSave={save} onCancel={() => setEditing(false)} />
      ) : (
        <>
          {insurance.expiresOn ? (
            <p>
              {fullDate(insurance.expiresOn)} 到期 {label && <span className={`badge ${label.badge}`}>{label.text}</span>}
            </p>
          ) : (
            <p className="muted">還沒記意外險到期日。也可以請師傅從「我的行程」連結自己填。</p>
          )}
          {insurance.note && <p>{insurance.note}</p>}
          {source && <p className="hint">{source}</p>}
          <div className="button-row">
            <button type="button" className="button button--quiet button--small" onClick={() => setEditing(true)}>
              {insurance.expiresOn ? '編輯' : '填寫'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export default CrewInsuranceCard
