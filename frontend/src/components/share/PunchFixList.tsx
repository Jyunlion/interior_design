import { useContext, useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl } from '../../api/client.ts'
import type { SharePunchItem, ShareView } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { mainPhotoOf, markOn } from '../../lib/photoMark.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { maxSignerNameLength, missingNameError, SharedSignerFieldContext } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import MarkedPhoto from '../MarkedPhoto.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import ShareFold from './ShareFold.tsx'

const maxPhotos = 3

type Props = {
  token: string
  items: SharePunchItem[]
  crewName: string
  onUpdated: (view: ShareView) => void
  folded?: boolean
}

function PunchFixList({ token, items, crewName, onUpdated, folded = false }: Props) {
  const waiting = items.filter((item) => !item.fixReport).length
  if (folded) {
    return (
      <ShareFold id="punch-fix-title" title="驗收缺失" meta={waiting > 0 ? `${waiting} 項待改善` : '都回報了，等設計師確認'} metaTone={waiting > 0 ? 'danger' : undefined}>
        <PunchFixRows token={token} items={items} crewName={crewName} waiting={waiting} onUpdated={onUpdated} />
      </ShareFold>
    )
  }
  return (
    <section className="stack" aria-label="驗收缺失">
      <h2>{waiting > 0 ? `要改善的缺失（${waiting} 項）` : '驗收缺失'}</h2>
      <PunchFixRows token={token} items={items} crewName={crewName} waiting={waiting} onUpdated={onUpdated} />
    </section>
  )
}

function PunchFixRows({ token, items, crewName, waiting, onUpdated }: Omit<Props, 'folded'> & { waiting: number }) {
  return (
    <>
      {items.length === 0 ? (
        <p className="muted">目前沒有要改善的缺失，謝謝您！</p>
      ) : (
        <p className="hint">{waiting > 0 ? '改好一項就按那一項的「改好了，回報」，可以附照片。' : '都回報了，等設計師確認。'}</p>
      )}
      <ul className="group">
        {items.map((item) => (
          <PunchFixRow key={item.id} token={token} item={item} crewName={crewName} onUpdated={onUpdated} />
        ))}
      </ul>
    </>
  )
}

type RowProps = { token: string; item: SharePunchItem; crewName: string; onUpdated: (view: ShareView) => void }

function PunchFixRow({ token, item, crewName, onUpdated }: RowProps) {
  const [open, setOpen] = useState(false)
  const report = item.fixReport
  return (
    <li className="group__item punch-item">
      <div className="row">
        <span className="group__title">{item.location || '缺失'}</span>
        <span className={`badge ${report ? 'badge--replied' : 'badge--warning'}`}>{report ? '已回報，待設計師確認' : '待改善'}</span>
      </div>
      <p className="pre-wrap punch-item__text">{item.description}</p>
      {item.recheck?.note && !report && <p className="text-warning">設計師複驗：{item.recheck.note}</p>}
      <DefectPhotos token={token} item={item} />
      {report && (
        <div className="stack">
          <p className="hint">
            {report.by} 於 {formatDateTime(report.at)} 回報已改善{report.note && `：${report.note}`}
          </p>
          <SharePhotos token={token} photoIds={report.photoIds} alt="改善後照片" />
        </div>
      )}
      {open ? (
        <PunchFixForm
          token={token}
          item={item}
          crewName={report?.by || crewName}
          onCancel={() => setOpen(false)}
          onUpdated={(view) => {
            setOpen(false)
            onUpdated(view)
          }}
        />
      ) : (
        <button type="button" className={`button no-print ${report ? 'button--quiet button--small' : 'button--primary button--block'}`} onClick={() => setOpen(true)}>
          {report ? '重新回報' : '改好了，回報'}
        </button>
      )}
    </li>
  )
}

function DefectPhotos({ token, item }: { token: string; item: SharePunchItem }) {
  const marked = item.mark && mainPhotoOf(item)
  if (!marked) {
    return <SharePhotos token={token} photoIds={item.photoIds} alt="缺失照片" />
  }
  const src = sharePhotoUrl(token, marked)
  return (
    <>
      <a href={src} target="_blank" rel="noreferrer">
        <MarkedPhoto src={screenUrl(src)} alt="圈出位置的缺失照片" mark={markOn(item, marked)} />
      </a>
      <SharePhotos token={token} photoIds={item.photoIds.filter((id) => id !== marked)} alt="缺失照片" />
    </>
  )
}

function SharePhotos({ token, photoIds, alt }: { token: string; photoIds: number[]; alt: string }) {
  return <PhotoLinks ids={photoIds} srcFor={(id) => sharePhotoUrl(token, id)} alt={alt} />
}

type FormProps = {
  token: string
  item: SharePunchItem
  crewName: string
  onCancel: () => void
  onUpdated: (view: ShareView) => void
}

function PunchFixForm({ token, item, crewName, onCancel, onUpdated }: FormProps) {
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [note, setNote] = useState('')
  const shared = useContext(SharedSignerFieldContext)
  const [ownName, setName] = useState(crewName)
  const name = shared ? shared.name : ownName
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError(shared ? missingNameError(shared) : '請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      const view = await api.reportPunchFix(token, item.id, { name: name.trim(), note: note.trim(), photoIds })
      shared?.remember(name)
      setError('')
      setBusy(false)
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form className="stack no-print" onSubmit={handleSubmit} aria-label="回報已改善">
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => api.uploadPunchFixPhoto(token, item.id, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxPhotos))}
        full={photoIds.length >= maxPhotos}
        addLabel={`拍改善後的照片（選填，最多 ${maxPhotos} 張）`}
        alt="改善後照片"
      />
      <label className="field">
        <span>說明（選填）</span>
        <textarea className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：已重新補土上漆" />
      </label>
      {!shared && (
        <label className="field">
          <span>回報人姓名</span>
          <input className="input" value={ownName} onChange={(e) => setName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
        </label>
      )}
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
          送出改善回報
        </button>
        <button type="button" className="button button--quiet" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

export default PunchFixList
