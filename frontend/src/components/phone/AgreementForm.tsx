import { useState } from 'react'
import { Link } from 'react-router'
import { phoneAgreementsApi } from '../../api/phoneAgreements.ts'
import type { PhoneAgreementDraft, PhoneAgreementKind, PhoneAgreementPlace, PlacedPhoneAgreement } from '../../api/types.ts'
import { announceAgreement, guessedKind, maxPhoneAgreement, phoneAgreementKinds, phoneAgreementLabels, phoneAgreementMessage, visitChoiceText, announceVisit } from '../../lib/phoneAgreements.ts'
import { formatDayRange } from '../../lib/dateText.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import PhoneConfirm from './PhoneConfirm.tsx'
import '../../styles/phone-agreements.css'
import { errorMessage } from '../../api/request.ts'
import { schedulePath, type VisitEdit } from '../../lib/casePlaces.ts'

type Props = { place: PhoneAgreementPlace; onSaved?: (agreement: PlacedPhoneAgreement) => void; onClose: () => void }

function AgreementForm({ place, onSaved, onClose }: Props) {
  const loaded = useLoaded(`phone-agreement:${place.visitId}:${place.contactId}`, () => phoneAgreementsApi.draft(place))
  const [saved, setSaved] = useState<PlacedPhoneAgreement | null>(null)

  if (saved) {
    return <Recorded agreement={saved} onClose={onClose} />
  }
  if (!loaded.value) {
    return loaded.phase === 'failed' ? <LoadRetryNotice text={`師傅的進場沒載入。${loaded.error}`} onRetry={loaded.reload} /> : <p className="muted">載入中…</p>
  }
  return (
    <Fields
      draft={loaded.value}
      onSaved={(agreement, contactId) => {
        setSaved(agreement)
        onSaved?.(agreement)
        announceAgreement(agreement, contactId)
      }}
    />
  )
}

function Fields({ draft, onSaved }: { draft: PhoneAgreementDraft; onSaved: (agreement: PlacedPhoneAgreement, contactId: number) => void }) {
  const { crewName, visits, contactId } = draft
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<PhoneAgreementKind | null>(null)
  const [visitId, setVisitId] = useState(draft.visitId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [phoned, setPhoned] = useState<number[]>([])
  const about = visits.find(({ id }) => id === visitId)
  const kind = picked ?? guessedKind(text)
  const who = crewName.trim() || '師傅'

  async function save(): Promise<boolean> {
    if (!text.trim()) {
      setError('寫一句講好的內容')
      return false
    }
    setBusy(true)
    try {
      onSaved(await phoneAgreementsApi.record({ visitId, contactId: visitId ? 0 : contactId, kind: kind ?? 'other', text }), contactId)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: text, what: `和${who}電話講好的`, save })

  return (
    <form ref={form} className="phone-form" onSubmit={submit} aria-label={`記下和${who}講好的`}>
      <label className="field">
        <span>和{who}講好什麼？</span>
        <textarea autoFocus className="input" rows={2} maxLength={maxPhoneAgreement} placeholder="例：插座多三個，加 2400" value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <div className="chip-row" role="group" aria-label="講好的是哪一種">
        {phoneAgreementKinds.map((option) => (
          <button key={option} type="button" className={`chip-link${kind === option ? ' chip-link--active' : ''}`} aria-pressed={kind === option} onClick={() => setPicked(option)}>
            {phoneAgreementLabels[option]}
          </button>
        ))}
      </div>
      {visits.length > 1 || (visits.length === 1 && contactId > 0) ? (
        <label className="field">
          <span>哪一次進場</span>
          <select className="input" value={visitId} onChange={(event) => setVisitId(Number(event.target.value))}>
            {visits.map((visit) => (
              <option key={visit.id} value={visit.id}>
                {visitChoiceText(visit)}
              </option>
            ))}
            {contactId > 0 && <option value={0}>不是某一次進場的事</option>}
          </select>
        </label>
      ) : (
        <p className="muted">{visits.length === 1 ? `記在 ${visitChoiceText(visits[0])}` : `記在${who}的頁面`}</p>
      )}
      {about?.unconfirmed && (
        <PhoneConfirm
          visitId={about.id}
          who={who}
          byPhone={phoned.includes(about.id)}
          onChanged={({ id, confirmedByPhone }) => {
            setPhoned((before) => [...before.filter((other) => other !== id), ...(confirmedByPhone ? [id] : [])])
            announceVisit(id, contactId)
          }}
        >
          <p>{phoned.includes(about.id) ? `✓ 電話確認 ${formatDayRange(about.startsOn, about.endsOn)}進場` : `${formatDayRange(about.startsOn, about.endsOn)}還沒確認進場`}</p>
        </PhoneConfirm>
      )}
      <ErrorText message={error} />
      <button type="submit" className="button button--primary button--block" disabled={busy}>
        {busy ? '記錄中…' : '記下來'}
      </button>
    </form>
  )
}

const notChanged: Partial<Record<PhoneAgreementKind, { note: string; action: string; edit: VisitEdit }>> = {
  date: { note: '排程的日期還沒改', action: '去改日期', edit: 'date' },
  price: { note: '議定工錢還沒改', action: '去改工錢', edit: 'pay' },
}

function Recorded({ agreement, onClose }: { agreement: PlacedPhoneAgreement; onClose: () => void }) {
  const { id, kind, text, visit } = agreement
  const next = visit && notChanged[kind]
  return (
    <div className="phone-form">
      <p role="status">
        <strong className="phone-form__done">✓ 記下來了</strong>
      </p>
      <p className="phone-form__quote">
        {phoneAgreementLabels[kind]}：{text}
      </p>
      {next && (
        <p className="phone-form__next">
          <span>{next.note}</span>
          <Link to={schedulePath(visit.caseId, visit.id)} state={{ edit: next.edit }} onClick={onClose}>
            {next.action} ›
          </Link>
        </p>
      )}
      <LineShareLink className="button button--line button--block" message={phoneAgreementMessage(agreement, visit)} onShared={() => void phoneAgreementsApi.told(id).catch(() => undefined)}>
        傳 LINE 請他回一聲
      </LineShareLink>
      <button type="button" className="button button--quiet button--block" onClick={onClose}>
        好了
      </button>
    </div>
  )
}

export default AgreementForm
