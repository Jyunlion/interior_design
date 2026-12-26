import { useState } from 'react'
import type { CrewClaim, CrewContactDetail, CrewContactInput } from '../../api/types.ts'
import { workAhead } from '../../lib/crewBook.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { leaveQuietly } from '../../lib/leaving.ts'
import { useCrewLink } from '../../lib/useCrewLink.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import PhoneAgreements from '../phone/PhoneAgreements.tsx'
import CrewContactForm from '../CrewContactForm.tsx'
import CrewInsuranceCard from '../CrewInsuranceCard.tsx'
import ErrorText from '../ErrorText.tsx'
import CrewAliasSuggestions from './CrewAliasSuggestions.tsx'
import CrewBankCard from './CrewBankCard.tsx'
import CrewCard from './CrewCard.tsx'
import CrewClaims from './CrewClaims.tsx'
import CrewMoney from './CrewMoney.tsx'
import CrewPhotos from './CrewPhotos.tsx'
import CrewScheduleLink from './CrewScheduleLink.tsx'
import CrewStatementLink from './CrewStatementLink.tsx'
import CrewRecordPanel from './CrewRecordPanel.tsx'
import { WorkAhead } from './CrewWork.tsx'
import { crewsApi } from '../../api/crews.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { id: number; onChanged?: () => void; onDeleted: () => void }

function CrewProfile({ id, onChanged, onDeleted }: Props) {
  const [detail, setDetail] = useState<CrewContactDetail | null>(null)
  const [resolved, setResolved] = useState<ReadonlyMap<number, CrewClaim['status']>>(new Map())
  const [editing, setEditing] = useState(false)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [error, setError] = useState('')
  const today = todayInTaipei()

  const { load, changed } = useFreshLoad(
    id,
    () => crewsApi.getCrewContact(id),
    (loaded) => {
      setDetail(loaded)
      setResolved(new Map())
    },
    (failure) => setError(errorMessage(failure)),
  )

  function reload() {
    void load()
    onChanged?.()
  }

  const schedule = useCrewLink({ make: () => crewsApi.crewScheduleLink(id), revoke: () => crewsApi.revokeCrewScheduleLink(id), onChanged: load })

  async function save(input: CrewContactInput): Promise<boolean> {
    try {
      await crewsApi.updateCrewContact(id, input)
      setEditing(false)
      setError('')
      reload()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function remove() {
    await crewsApi.deleteCrewContact(id)
    leaveQuietly(onDeleted)
  }

  function markResolved(claim: CrewClaim) {
    setResolved((current) => new Map(current).set(claim.id, claim.status))
    changed()
  }

  if (!detail) {
    return (
      <>
        <ErrorText message={error} />
        {!error && <p className="muted">載入中…</p>}
      </>
    )
  }

  const { contact } = detail
  const ahead = workAhead(detail.assignments, today)

  return (
    <div className="crew-profile">
      <ErrorText message={error} />
      {editing ? (
        <CrewContactForm initial={contact} submitLabel="儲存" onSubmit={save} onCancel={() => setEditing(false)} />
      ) : (
        <CrewCard
          contact={contact}
          visits={ahead}
          today={today}
          scheduleToken={detail.scheduleToken}
          schedule={schedule}
          scheduleOpen={scheduleOpen}
          onSchedule={() => {
            setScheduleOpen(true)
            schedule.create()
          }}
          onEdit={() => setEditing(true)}
          deleteWarning={detail.phoneAgreements?.some(({ caseId }) => caseId === 0) ? '過去的排程和支出不受影響，只記在這位師傅的電話紀錄會一起刪掉。' : '過去的排程和支出不受影響。'}
          onDelete={remove}
        />
      )}
      <WorkAhead visits={ahead} today={today} />
      <PhoneAgreements place={{ visitId: 0, contactId: id }} crewName={contact.name} agreements={detail.phoneAgreements ?? []} onChanged={load} />
      <CrewRecordPanel name={contact.name} record={detail.record} today={today} onChanged={reload} />
      <CrewAliasSuggestions contactId={id} name={contact.name} suggestions={detail.payeeSuggestions} onChanged={reload} />
      <CrewMoney detail={detail} />
      <CrewClaims detail={detail} resolved={resolved} onResolved={markResolved} onChanged={reload} />
      <CrewPhotos photos={detail.workPhotos} today={today} />
      <div className="group">
        <CrewBankCard contact={contact} account={detail.bankAccount ?? null} onChanged={load} />
        <CrewInsuranceCard contact={contact} onSaved={reload} />
        <CrewScheduleLink link={schedule} name={contact.name} token={detail.scheduleToken} lastOpenedAt={detail.scheduleLastOpenedAt} open={scheduleOpen} onOpenChange={setScheduleOpen} />
        <CrewStatementLink detail={detail} onChanged={load} />
      </div>
    </div>
  )
}

export default CrewProfile
