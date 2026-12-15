import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CrewAgreedPaySaved, CrewAssignment } from '../api/types.ts'
import { parseClaimAmount } from '../lib/crewClaims.ts'
import { agreedPayMessage, lastPayHint, type AgreedPayCrew, type LastPayHint } from '../lib/crewPay.ts'
import { formatMoney } from '../lib/format.ts'
import { lineShareUrl, shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'

type Props = {
  crew: AgreedPayCrew & Pick<CrewAssignment, 'id' | 'caseId'>
  who: string
  onSaved: (assignment: CrewAssignment) => void
}

function CrewPayQuickEdit({ crew, who, onSaved }: Props) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [hint, setHint] = useState<LastPayHint | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<CrewAgreedPaySaved | null>(null)
  const [sent, setSent] = useState(false)
  const amount = parseClaimAmount(text)

  async function start() {
    setOpen(true)
    if (!crew.crewName.trim()) {
      return
    }
    const found = await api
      .crewLastPay(crew.caseId, crew.crewName, crew.trade)
      .then((response) => response.last ?? null)
      .catch(() => null)
    const next = lastPayHint(found, crew.trade)
    setHint(next)
    if (next?.prefill) {
      setText((current) => current || String(next.prefill))
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (amount === null) {
      return
    }
    setBusy(true)
    try {
      setSaved(await api.setCrewAgreedPay(crew.id, amount))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  if (saved?.agreedPay) {
    const message = agreedPayMessage(saved, saved.agreedPay, saved.shareToken ? shareUrl(saved.shareToken) : '')
    return (
      <div className="crew-row__pay stack" role="status" aria-label={`${who}的工錢已存`}>
        <p className="crew-status crew-status--confirmed">
          ✓ 工錢講好 {formatMoney(saved.agreedPay)}
          {sent && '・已開 LINE'}
        </p>
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => onSaved(saved)}>
            完成
          </button>
          <a
            className={`button ${sent ? 'button--secondary' : 'button--line'}`}
            href={lineShareUrl(message)}
            target="_blank"
            rel="noreferrer"
            aria-label={`LINE 給${who}確認工錢`}
            onClick={() => setSent(true)}
          >
            {sent ? '再傳一次' : 'LINE 給師傅確認工錢'}
          </a>
        </div>
      </div>
    )
  }

  if (!open) {
    return (
      <div className="crew-row__pay">
        <button type="button" className="crew-pay-mark" aria-label={`填${who}的議定工錢`} onClick={start}>
          <span>還沒講好工錢</span>
          <span className="crew-pay-mark__action">填上 ›</span>
        </button>
      </div>
    )
  }

  return (
    <form className="crew-row__pay stack" onSubmit={save} aria-label={`${who}的議定工錢`}>
      <label className="field">
        <span>議定工錢（{crew.trade}）</span>
        <input className="input" inputMode="numeric" placeholder="例：65000" value={text} autoFocus onChange={(event) => setText(event.target.value)} />
      </label>
      {hint && <p className="muted">{hint.text}</p>}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setOpen(false)}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || amount === null}>
          存工錢
        </button>
      </div>
    </form>
  )
}

export default CrewPayQuickEdit
