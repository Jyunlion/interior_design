import { useState, type FormEvent } from 'react'
import { errorMessage, intakeApi, shareIntakePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ClientIntakeForm, ClientIntakeShare, IntakeHouseType } from '../../api/types.ts'
import { budgetFromWan, houseTypes, intakeSummary, wanFromBudget } from '../../lib/clientIntakes.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'

const maxPhotos = 10
const maxSpaces = 1000

type Props = { token: string; intake: ClientIntakeForm; onUpdated: (view: ClientIntakeShare) => void }

function SubmittedAnswers({ token, intake }: { token: string; intake: ClientIntakeForm }) {
  return (
    <section className="card stack" aria-label="您填寫的需求">
      <p className="group__title">{intake.contactName}</p>
      {(intake.phone || intake.address) && <p className="muted">{[intake.phone, intake.address].filter(Boolean).join('，')}</p>}
      {intakeSummary(intake).map((line) => (
        <p key={line} className="pre-wrap">
          {line}
        </p>
      ))}
      {intake.photoIds.length > 0 && (
        <div className="photo-grid">
          {intake.photoIds.map((id) => (
            <a key={id} href={shareIntakePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(shareIntakePhotoUrl(token, id))} alt="現況照片" loading="lazy" />
            </a>
          ))}
        </div>
      )}
    </section>
  )
}

function ClientIntakeView({ token, intake, onUpdated }: Props) {
  const [editing, setEditing] = useState(!intake.submittedAt && !intake.locked)
  const [contactName, setContactName] = useState(intake.contactName || intake.label)
  const [phone, setPhone] = useState(intake.phone)
  const [address, setAddress] = useState(intake.address)
  const [area, setArea] = useState(intake.areaPing > 0 ? String(intake.areaPing) : '')
  const [budget, setBudget] = useState(wanFromBudget(intake.budget))
  const [houseType, setHouseType] = useState<IntakeHouseType>(intake.houseType)
  const [spaces, setSpaces] = useState(intake.spaces)
  const [finishBy, setFinishBy] = useState(intake.finishBy)
  const [photoIds, setPhotoIds] = useState(intake.photoIds)
  const [photosPending, setPhotosPending] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!contactName.trim()) {
      setError('請填寫怎麼稱呼您')
      return
    }
    const areaPing = area.trim() === '' ? 0 : Number(area)
    if (!Number.isFinite(areaPing) || areaPing < 0) {
      setError('坪數請只填數字，例如 32.5')
      return
    }
    const budgetAmount = budgetFromWan(budget)
    if (budgetAmount === null) {
      setError('預算請只填數字（萬元），例如 150')
      return
    }
    setBusy(true)
    try {
      const view = await intakeApi.submit(token, {
        contactName: contactName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        areaPing,
        budget: budgetAmount,
        houseType,
        spaces: spaces.trim(),
        finishBy,
        photoIds,
      })
      setError('')
      setEditing(false)
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (intake.locked) {
    return (
      <div className="stack">
        <p className="notice">設計師已經收到並依這份需求建立案件，要補充或修改請直接在 LINE 告訴設計師。</p>
        <SubmittedAnswers token={token} intake={intake} />
      </div>
    )
  }

  if (!editing) {
    return (
      <div className="stack">
        <p className="notice notice--done">
          已送給設計師{intake.submittedAt && `（${formatShortDateTime(intake.submittedAt)}）`}，謝謝您！見面前想到什麼都可以再修改。
        </p>
        <SubmittedAnswers token={token} intake={intake} />
        <button type="button" className="button button--secondary button--block no-print" onClick={() => setEditing(true)}>
          修改內容
        </button>
      </div>
    )
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      <p className="hint">見面前先讓設計師了解您的需求。除了稱呼，其他都可以先不填，之後還能再改。</p>
      <label className="field">
        <span>怎麼稱呼您</span>
        <input className="input" value={contactName} maxLength={40} autoComplete="name" placeholder="例：王小姐" onChange={(e) => setContactName(e.target.value)} />
      </label>
      <label className="field">
        <span>聯絡電話（選填）</span>
        <input className="input" type="tel" value={phone} maxLength={30} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label className="field">
        <span>房子地址（選填）</span>
        <input className="input" value={address} maxLength={200} autoComplete="street-address" placeholder="例：台北市大安區復興南路一段" onChange={(e) => setAddress(e.target.value)} />
      </label>
      <fieldset className="stack fieldset">
        <legend>屋況</legend>
        <div className="segmented" role="group" aria-label="屋況">
          {houseTypes.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={houseType === option.key}
              className={`segmented__option${houseType === option.key ? ' segmented__option--active' : ''}`}
              onClick={() => setHouseType(houseType === option.key ? '' : option.key)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid-2">
        <label className="field">
          <span>室內坪數</span>
          <input className="input" inputMode="decimal" value={area} placeholder="例：32.5" onChange={(e) => setArea(e.target.value)} />
        </label>
        <label className="field">
          <span>裝修預算（萬元）</span>
          <input className="input" inputMode="decimal" value={budget} placeholder="例：150" onChange={(e) => setBudget(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>空間需求</span>
        <textarea
          className="input"
          rows={4}
          maxLength={maxSpaces}
          value={spaces}
          placeholder={'例：三房兩廳，主臥想要更衣室\n廚房改開放式、需要很多收納\n家裡有長輩和貓'}
          onChange={(e) => setSpaces(e.target.value)}
        />
      </label>
      <label className="field">
        <span>希望什麼時候完工</span>
        <input className="input" type="month" value={finishBy} onChange={(e) => setFinishBy(e.target.value)} />
      </label>
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => intakeApi.uploadPhoto(token, file)}
        srcFor={(id) => shareIntakePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(ids) => setPhotoIds(ids.slice(0, maxPhotos))}
        disabled={photoIds.length >= maxPhotos}
        addLabel="加入現況照片（最多 10 張）"
        alt="現況照片"
      />
      <ErrorText message={error} />
      <button type="submit" className="button button--primary button--block button--large" disabled={busy || photosPending > 0}>
        送給設計師
      </button>
      {intake.submittedAt && (
        <button type="button" className="button button--quiet" onClick={() => setEditing(false)}>
          不修改
        </button>
      )}
    </form>
  )
}

export default ClientIntakeView
