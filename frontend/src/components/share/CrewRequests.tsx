import { useState, type FormEvent } from 'react'
import type { ShareCrew, ShareCrewRequest } from '../../api/types.ts'
import { composeItem, crewRequestPicks, neededChoices, neededLabel, openCount, requestSummary, type CrewRequestPick } from '../../lib/crewRequests.ts'
import { formatDateTime, todayInTaipei } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import SignerNameField from './SignerNameField.tsx'
import { crewShareApi } from '../../api/crewShare.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { useSharedSendOnce } from '../../lib/sharedPage.ts'
import { errorMessage } from '../../api/request.ts'

const statusLabels = { open: '等設計師處理', handled: '設計師已處理' }

function RequestRow({ token, request }: { token: string; request: ShareCrewRequest }) {
  const needed = neededLabel(request.neededOn)
  return (
    <li className="group__item crew-request">
      <div className="row">
        <span className="group__title">{requestSummary(request)}</span>
        <StatusBadge status={request.status} label={statusLabels[request.status]} />
      </div>
      <span className="muted">
        {request.requester} {formatDateTime(request.createdAt)} 回報{needed && `・${needed}`}
      </span>
      {request.reply && <p className="notice notice--done pre-wrap">設計師回覆：{request.reply}</p>}
      <PhotoLinks ids={request.photoIds} srcFor={(id) => sharePhotoUrl(token, id)} alt="叫料照片" />
    </li>
  )
}

function RequestForm({ token, onUpdated, onClose }: UpdateProps & { onClose: () => void }) {
  const today = todayInTaipei()
  const [pick, setPick] = useState<CrewRequestPick>('')
  const [item, setItem] = useState('')
  const [quantity, setQuantity] = useState('')
  const [neededOn, setNeededOn] = useState('')
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [photosPending, setPhotosPending] = useState(0)
  const signer = useSignerField()
  const sendOnce = useSharedSendOnce()
  const name = signer.name
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const composed = composeItem(pick, item)
    if (!composed) {
      setError('請點一個快選或寫要什麼')
      return
    }
    if (!name.trim()) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      onUpdated(await sendOnce((key) => crewShareApi.submitCrewRequest(token, { name: name.trim(), item: composed, quantity: quantity.trim(), neededOn, photoIds }, key)), '✓ 已告訴設計師，處理好會寫在「叫料」')
      signer.remember(name)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form className="stack no-print" onSubmit={handleSubmit} aria-label="回報缺料或要準備的東西">
      <fieldset className="field">
        <legend>是什麼事？</legend>
        <div className="chip-row">
          {crewRequestPicks.map((label) => (
            <button
              key={label}
              type="button"
              className={`chip-link${pick === label ? ' chip-link--active' : ''}`}
              aria-pressed={pick === label}
              onClick={() => setPick(pick === label ? '' : label)}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>要什麼（品名、規格）</span>
        <input className="input" value={item} maxLength={80} onChange={(e) => setItem(e.target.value)} placeholder="例：4 分 PVC 管、矽利康白色" />
      </label>
      <label className="field">
        <span>數量（選填）</span>
        <input className="input" value={quantity} maxLength={30} onChange={(e) => setQuantity(e.target.value)} placeholder="例：20 支" />
      </label>
      <fieldset className="field">
        <legend>什麼時候要（選填）</legend>
        <div className="chip-row">
          {neededChoices(today).map((choice) => (
            <button
              key={choice.label}
              type="button"
              className={`chip-link${neededOn === choice.date ? ' chip-link--active' : ''}`}
              aria-pressed={neededOn === choice.date}
              onClick={() => setNeededOn(neededOn === choice.date ? '' : choice.date)}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <input className="input" type="date" min={today} value={neededOn} onChange={(e) => setNeededOn(e.target.value)} aria-label="需要日期" />
      </fieldset>
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => crewShareApi.uploadCrewRequestPhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(-1))}
        full={photoIds.length >= 1}
        addLabel="拍一張照片（選填）"
        alt="叫料照片"
      />
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="button button--primary button--large" disabled={busy || photosPending > 0}>
          送給設計師
        </button>
      </div>
    </form>
  )
}

function CrewRequests({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  const [open, setOpen] = useState(false)
  const requests = crew.requests ?? []
  const waiting = openCount(requests)
  const meta = waiting > 0 ? `${waiting} 項等處理` : requests.length > 0 ? `${requests.length} 項` : ''
  return (
    <ShareFold icon={<CrewIcon shape="requests" />} id="crew-requests-title" title="叫料／要準備的東西" meta={meta} className="crew-requests">
      <p className="hint">缺料，或要業主、設計師先準備的。</p>
      {open ? (
        <RequestForm token={token} onUpdated={onUpdated} onClose={() => setOpen(false)} />
      ) : (
        <button type="button" className="button button--secondary button--large button--block no-print" onClick={() => setOpen(true)}>
          回報缺料或要準備的東西
        </button>
      )}
      {requests.length > 0 && (
        <ul className="group">
          {requests.map((request) => (
            <RequestRow key={request.id} token={token} request={request} />
          ))}
        </ul>
      )}
    </ShareFold>
  )
}

export default CrewRequests
