import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { errorMessage, intakeApi, intakePhotoUrl, thumbUrl } from '../api/client.ts'
import type { ClientIntake } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ShareActions from '../components/ShareActions.tsx'
import { intakeMessage, intakeStatus, intakeSummary, intakeTitle } from '../lib/clientIntakes.ts'
import { intakeNeedsReminder, intakeReminderMessage, remindedOnText } from '../lib/clientReminders.ts'
import { formatShortDateTime } from '../lib/format.ts'
import { lineShareUrl, shareUrl } from '../lib/share.ts'

function CreateIntakeForm({ onCreated }: { onCreated: (intake: ClientIntake) => void }) {
  const [label, setLabel] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      onCreated(await intakeApi.create({ label: label.trim(), note: note.trim() }))
      setLabel('')
      setNote('')
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card stack" onSubmit={handleSubmit} aria-label="產生需求調查連結">
      <p className="hint">還沒成案前傳給潛在業主，請對方填預算、坪數、屋況、空間需求、希望完工時間並附現況照片，見面前就掌握需求。</p>
      <label className="field">
        <span>稱呼（選填，會出現在對方畫面）</span>
        <input className="input" value={label} maxLength={40} placeholder="例：王小姐" onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label className="field">
        <span>備註（選填，只有你看得到）</span>
        <input className="input" value={note} maxLength={500} placeholder="例：朋友介紹、12/20 看屋" onChange={(e) => setNote(e.target.value)} />
      </label>
      <ErrorText message={error} />
      <button type="submit" className="button button--primary" disabled={busy}>
        產生需求調查連結
      </button>
    </form>
  )
}

function IntakeAnswers({ intake }: { intake: ClientIntake }) {
  const contact = [intake.phone, intake.address].filter(Boolean).join('，')
  return (
    <div className="stack">
      {contact && <p>{contact}</p>}
      {intakeSummary(intake).map((line) => (
        <p key={line} className="pre-wrap">
          {line}
        </p>
      ))}
      {intake.photoIds.length > 0 && (
        <div className="photo-grid">
          {intake.photoIds.map((id) => (
            <a key={id} href={intakePhotoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(intakePhotoUrl(id))} alt="現況照片" loading="lazy" />
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

function intakeTime(intake: ClientIntake): string {
  if (intake.updatedAt) {
    return `${formatShortDateTime(intake.updatedAt)} 填寫`
  }
  if (intake.lastOpenedAt) {
    return `${formatShortDateTime(intake.lastOpenedAt)} 看過，對方還沒填`
  }
  return `${formatShortDateTime(intake.createdAt)} 產生，對方還沒填`
}

function IntakeReminder({ intake, onChanged, onError }: { intake: ClientIntake; onChanged: (intake: ClientIntake) => void; onError: (message: string) => void }) {
  async function record() {
    try {
      onChanged(await intakeApi.recordReminder(intake.id))
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  return (
    <div className="row">
      <a
        className="button button--line button--small"
        href={lineShareUrl(intakeReminderMessage(intake.label, shareUrl(intake.token)))}
        target="_blank"
        rel="noreferrer"
        onClick={() => void record()}
      >
        LINE 提醒填寫
      </a>
      {intake.lastRemindedAt && <span className="muted">{remindedOnText(intake.lastRemindedAt, intake.remindCount)}</span>}
    </div>
  )
}

function IntakeItem({ intake, open, now, onChanged }: { intake: ClientIntake; open: boolean; now: Date; onChanged: (intake: ClientIntake) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const status = intakeStatus(intake)
  const shareable = intake.status === 'waiting' || intake.status === 'submitted'

  async function run(action: () => Promise<ClientIntake>) {
    setBusy(true)
    try {
      onChanged(await action())
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="group__item">
      <details open={open}>
        <summary className="row">
          <span className="group__main">
            <span className="group__title">{intakeTitle(intake)}</span>
            <span className="muted">{intakeTime(intake)}</span>
          </span>
          <span className={`badge badge--${status.badge}`}>{status.text}</span>
        </summary>
        <div className="stack">
          {intake.note && <p className="muted pre-wrap">備註：{intake.note}</p>}
          {intake.submittedAt && <IntakeAnswers intake={intake} />}
          <ErrorText message={error} />
          {intakeNeedsReminder(intake, now) && <IntakeReminder intake={intake} onChanged={onChanged} onError={setError} />}
          {intake.status === 'submitted' && (
            <Link className="button button--primary button--block" to={`/cases/new?intake=${intake.id}`}>
              建立案件
            </Link>
          )}
          {intake.caseId !== null && (
            <Link className="button button--secondary button--block" to={`/cases/${intake.caseId}`}>
              看案件
            </Link>
          )}
          {shareable && (
            <ShareActions
              token={intake.token}
              title={intake.submittedAt ? '對方建案前都能再修改' : '傳給對方填寫'}
              message={intakeMessage(intake.label, shareUrl(intake.token))}
              previewLabel="預覽對方畫面"
              onRevoke={busy ? undefined : () => run(() => intakeApi.disable(intake.id))}
            />
          )}
          {intake.status === 'disabled' && (
            <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => run(() => intakeApi.enable(intake.id))}>
              重新啟用連結
            </button>
          )}
        </div>
      </details>
    </li>
  )
}

function ClientIntakesPage() {
  const [intakes, setIntakes] = useState<ClientIntake[] | null>(null)
  const [searchParams] = useSearchParams()
  const [openId, setOpenId] = useState<number | null>(Number(searchParams.get('open')) || null)
  const [error, setError] = useState('')
  const [now] = useState(() => new Date())

  useEffect(() => {
    intakeApi
      .list()
      .then(setIntakes)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function replace(changed: ClientIntake) {
    setIntakes((current) => (current ?? []).map((intake) => (intake.id === changed.id ? changed : intake)))
  }

  return (
    <main className="page">
      <PageHeader title="新客需求調查" backTo="/" />
      <CreateIntakeForm
        onCreated={(created) => {
          setIntakes((current) => [created, ...(current ?? [])])
          setOpenId(created.id)
        }}
      />
      <ErrorText message={error} />
      {intakes?.length === 0 && <p className="empty">還沒有需求調查，產生一個連結傳到對方的 LINE 吧。</p>}
      {intakes && intakes.length > 0 && (
        <ul className="group" aria-label="需求調查">
          {intakes.map((intake) => (
            <IntakeItem key={intake.id} intake={intake} now={now} open={intake.id === openId || intake.status === 'submitted'} onChanged={replace} />
          ))}
        </ul>
      )}
    </main>
  )
}

export default ClientIntakesPage
