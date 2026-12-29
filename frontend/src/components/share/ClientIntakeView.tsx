import { useRef, useState, type FormEvent } from 'react'
import { intakeApi, shareIntakePhotoUrl } from '../../api/intakes.ts'
import type { ClientIntakeForm, ClientIntakeShare, IntakeHouseType } from '../../api/types.ts'
import { houseTypes, intakeSummary, parseAreaPing } from '../../lib/clientIntakes.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { intakeBudgetPreview, maxBudgetTextLength, readIntakeBudget, wanFromBudget } from '../../lib/intakeBudget.ts'
import { revealField } from '../../lib/reveal.ts'
import { loadLastClientName, saveLastClientName } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import IntakePhotos from '../IntakePhotos.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import IntakeLifestyleFields from './IntakeLifestyleFields.tsx'
import TellDesigner from './TellDesigner.tsx'
import { errorMessage } from '../../api/request.ts'

const maxPhotos = 10
const maxReferencePhotos = 6
const maxSpaces = 1000

type IntakeField = 'contactName' | 'area' | 'budget'
type FieldErrors = Partial<Record<IntakeField, string>>
const fieldOrder: IntakeField[] = ['contactName', 'area', 'budget']

function validate(contactName: string, area: string, budget: string): FieldErrors {
  const errors: FieldErrors = {}
  if (!contactName.trim()) {
    errors.contactName = '請填寫怎麼稱呼您'
  }
  if (parseAreaPing(area) === null) {
    errors.area = '坪數請填數字，例如 28 或 28.5 坪'
  }
  if (readIntakeBudget(budget) === null) {
    errors.budget = '這個金額太大了，請檢查有沒有多打 0'
  }
  return errors
}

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
      <IntakePhotos photoIds={intake.photoIds} referencePhotoIds={intake.referencePhotoIds} srcFor={(id) => shareIntakePhotoUrl(token, id)} />
    </section>
  )
}

function ClientIntakeView({ token, intake, onUpdated }: Props) {
  const [editing, setEditing] = useState(!intake.submittedAt && !intake.locked)
  const [contactName, setContactName] = useState(() => intake.contactName || loadLastClientName() || intake.label)
  const [phone, setPhone] = useState(intake.phone)
  const [address, setAddress] = useState(intake.address)
  const [area, setArea] = useState(intake.areaPing > 0 ? String(intake.areaPing) : '')
  const [budget, setBudget] = useState(intake.budgetText || wanFromBudget(intake.budget))
  const [houseType, setHouseType] = useState<IntakeHouseType>(intake.houseType)
  const [spaces, setSpaces] = useState(intake.spaces)
  const [finishBy, setFinishBy] = useState(intake.finishBy)
  const [photoIds, setPhotoIds] = useState(intake.photoIds)
  const [lifestyle, setLifestyle] = useState(intake.lifestyle)
  const [referencePhotoIds, setReferencePhotoIds] = useState(intake.referencePhotoIds)
  const [photosPending, setPhotosPending] = useState(0)
  const [referencesPending, setReferencesPending] = useState(0)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [busy, setBusy] = useState(false)
  const fieldElements = useRef<Partial<Record<IntakeField, HTMLInputElement | null>>>({})

  function fieldProps(field: IntakeField) {
    const message = fieldErrors[field]
    return {
      ref: (element: HTMLInputElement | null) => {
        fieldElements.current[field] = element
      },
      'aria-invalid': message ? true : undefined,
      'aria-describedby': message ? `intake-${field}-error` : undefined,
    }
  }

  function clearFieldError(field: IntakeField) {
    setFieldErrors((current) => {
      if (!current[field]) {
        return current
      }
      const rest = { ...current }
      delete rest[field]
      return rest
    })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const errors = validate(contactName, area, budget)
    setFieldErrors(errors)
    const firstInvalid = fieldOrder.find((field) => errors[field])
    const areaPing = parseAreaPing(area)
    const budgetAnswer = readIntakeBudget(budget)
    if (firstInvalid || areaPing === null || budgetAnswer === null) {
      setError('')
      revealField(firstInvalid ? fieldElements.current[firstInvalid] : null)
      return
    }
    setBusy(true)
    try {
      const view = await intakeApi.submit(token, {
        contactName: contactName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        areaPing,
        ...budgetAnswer,
        houseType,
        spaces: spaces.trim(),
        finishBy,
        lifestyle: { ...lifestyle, keepNote: lifestyle.keepNote.trim(), styleNote: lifestyle.styleNote.trim() },
        photoIds,
        referencePhotoIds,
      })
      saveLastClientName(contactName)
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
        <p className="notice notice--done">設計師已經收到，並依這份需求建立案件。</p>
        <TellDesigner about="之前填的需求調查" asks="想補充或修改" label="要補充或修改，用 LINE 跟設計師說" />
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
      <p className="hint">只有稱呼必填，其他可以先空著，之後還能再改。</p>
      <label className="field">
        <span>怎麼稱呼您</span>
        <input
          className="input"
          value={contactName}
          maxLength={40}
          autoComplete="name"
          placeholder="例：王小姐"
          {...fieldProps('contactName')}
          onChange={(e) => {
            setContactName(e.target.value)
            clearFieldError('contactName')
          }}
        />
        <ErrorText id="intake-contactName-error" message={fieldErrors.contactName ?? ''} />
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
          <input
            className="input"
            value={area}
            placeholder="例：28 坪"
            {...fieldProps('area')}
            onChange={(e) => {
              setArea(e.target.value)
              clearFieldError('area')
            }}
          />
          <ErrorText id="intake-area-error" message={fieldErrors.area ?? ''} />
        </label>
        <label className="field">
          <span>裝修預算（萬元）</span>
          <input
            className="input"
            value={budget}
            maxLength={maxBudgetTextLength}
            placeholder="例：120-150 萬"
            {...fieldProps('budget')}
            onChange={(e) => {
              setBudget(e.target.value)
              clearFieldError('budget')
            }}
          />
          {fieldErrors.budget ? (
            <ErrorText id="intake-budget-error" message={fieldErrors.budget} />
          ) : (
            intakeBudgetPreview(budget) && <span className="hint">{intakeBudgetPreview(budget)}</span>
          )}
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
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxPhotos))}
        full={photoIds.length >= maxPhotos}
        addLabel="加入現況照片（最多 10 張）"
        alt="現況照片"
      />
      <IntakeLifestyleFields lifestyle={lifestyle} onChange={setLifestyle} hasPhotos={referencePhotoIds.length > 0}>
        <PhotoUploader
          onPendingChange={setReferencesPending}
          upload={(file) => intakeApi.uploadPhoto(token, file)}
          srcFor={(id) => shareIntakePhotoUrl(token, id)}
          photoIds={referencePhotoIds}
          onChange={(change) => setReferencePhotoIds((ids) => change(ids).slice(0, maxReferencePhotos))}
          full={referencePhotoIds.length >= maxReferencePhotos}
          addLabel="加入風格參考照片（最多 6 張）"
          alt="參考照片"
        />
      </IntakeLifestyleFields>
      <ErrorText message={error} />
      <button type="submit" className="button button--primary button--block button--large" disabled={busy || photosPending + referencesPending > 0}>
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
