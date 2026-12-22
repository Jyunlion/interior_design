import { useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { RepairRequest, ShareView } from '../../api/types.ts'
import { useSignerField } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { formatDate } from '../../lib/format.ts'
import SignerNameField from './SignerNameField.tsx'

type RepairSectionProps = {
  token: string
  repairs: RepairRequest[]
  canRepair: boolean
  reporting: boolean
  promptElsewhere?: boolean
  onReportingChange: (reporting: boolean) => void
  onUpdated: (view: ShareView) => void
}

function RepairForm({ token, onUpdated, onCancel }: { token: string; onUpdated: (view: ShareView) => void; onCancel: () => void }) {
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')
  const signer = useSignerField()
  const { name } = signer
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!description.trim()) {
      setError('請說明要修理的狀況')
      return
    }
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      signer.remember(name)
      onUpdated(
        await api.reportRepair(token, {
          location: location.trim(),
          description: description.trim(),
          name: name.trim(),
          photoIds,
        }),
      )
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit}>
      <label className="field">
        <span>位置（選填）</span>
        <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="例如：主臥浴室" />
      </label>
      <label className="field">
        <span>發生什麼狀況</span>
        <textarea
          className="input"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="例如：洗手台下方漏水，櫃子底板濕了"
        />
      </label>
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => api.uploadSharePhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, 5))}
        disabled={photoIds.length >= 5}
        addLabel="拍照或選照片（最多 5 張）"
        alt="報修照片"
      />
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
        送出報修
      </button>
      <button type="button" className="button button--quiet" onClick={onCancel}>
        取消
      </button>
    </form>
  )
}

function RepairList({ token, repairs }: { token: string; repairs: RepairRequest[] }) {
  return (
    <ul className="group">
      {repairs.map((repair) => (
        <li key={repair.id} className="group__item">
          <div className="row">
            <span className="group__title">{repair.location || '報修'}</span>
            <StatusBadge status={repair.status === 'open' ? 'received' : repair.status} />
          </div>
          <p className="pre-wrap">{repair.description}</p>
          <span className="muted">
            {repair.reporter} {formatDate(repair.createdAt)} 回報
            {repair.handledAt && `，${formatDate(repair.handledAt)} 處理完成`}
          </span>
          {repair.photoIds.length > 0 && (
            <div className="photo-grid">
              {repair.photoIds.map((id) => (
                <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                  <img src={thumbUrl(sharePhotoUrl(token, id))} alt="報修照片" loading="lazy" />
                </a>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function RepairSection({ token, repairs, canRepair, reporting, promptElsewhere = false, onReportingChange: setReporting, onUpdated }: RepairSectionProps) {
  const showForm = canRepair && reporting
  const showPrompt = canRepair && !reporting && !promptElsewhere
  if (!showForm && !showPrompt && repairs.length === 0) {
    return null
  }
  const open = repairs.filter((repair) => repair.status === 'open')
  const handled = repairs.filter((repair) => repair.status !== 'open')
  return (
    <>
      <h2 id="repair-section">保固報修</h2>
      {showForm && (
        <RepairForm
          token={token}
          onCancel={() => setReporting(false)}
          onUpdated={(view) => {
            setReporting(false)
            onUpdated(view)
          }}
        />
      )}
      {showPrompt && (
        <div className="stack no-print">
          <p className="hint">拍照說明，設計師會與您聯絡。</p>
          <button type="button" className="button button--secondary" onClick={() => setReporting(true)}>
            我要報修
          </button>
        </div>
      )}
      {open.length > 0 && <RepairList token={token} repairs={open} />}
      {handled.length > 0 && (
        <details className="client-fold__list">
          <summary>已處理 {handled.length} 件</summary>
          <RepairList token={token} repairs={handled} />
        </details>
      )}
    </>
  )
}

export default RepairSection
