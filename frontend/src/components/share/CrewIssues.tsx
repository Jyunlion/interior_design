import { useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ShareCrew, ShareCrewIssue } from '../../api/types.ts'
import { crewIssuePayTexts, crewIssueProgressHints, crewIssueProgressLabels, crewIssuesMeta, maxCrewIssuePhotos, maxCrewIssueText } from '../../lib/crewIssues.ts'
import { formatDateTime } from '../../lib/format.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'

const issuesTitleId = 'crew-issues-title'

function WithdrawIssue({ token, issue, onUpdated }: UpdateProps & { issue: ShareCrewIssue }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function withdraw() {
    setBusy(true)
    try {
      onUpdated(await api.withdrawCrewIssue(token, issue.id))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (!asking) {
    return (
      <div className="button-row no-print">
        <button type="button" className="button button--quiet button--small" onClick={() => setAsking(true)}>
          撤回
        </button>
      </div>
    )
  }
  return (
    <div className="notice notice--warning stack no-print" role="group" aria-label="撤回這則回報">
      <p>撤回後設計師就不會再處理這則回報。</p>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => setAsking(false)}>
          不撤回
        </button>
        <button type="button" className="button button--danger-text button--small" disabled={busy} onClick={withdraw}>
          確定撤回
        </button>
      </div>
    </div>
  )
}

function IssueRow({ token, issue, onUpdated }: UpdateProps & { issue: ShareCrewIssue }) {
  const label = crewIssueProgressLabels[issue.progress]
  const hint = crewIssueProgressHints[issue.progress]
  const open = issue.progress === 'waiting'
  const pay = issue.extraPay && crewIssuePayTexts[issue.extraPay]
  return (
    <li className="group__item">
      <div className="row">
        <span className="muted">{formatDateTime(issue.createdAt)}</span>
        <StatusBadge status={label.badge} label={label.text} />
      </div>
      <p className="pre-wrap">{issue.description}</p>
      <span className="muted">
        {issue.reporter} 回報{open && issue.waiting && '・停下來等回覆'}
      </span>
      {issue.photoIds.length > 0 && (
        <div className="photo-grid">
          {issue.photoIds.map((id) => (
            <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(sharePhotoUrl(token, id))} alt="現場問題照片" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {hint && (
        <p className="group__title">
          {hint}
        </p>
      )}
      {pay && <p className={pay.settled ? 'hint' : 'notice notice--warning'}>{pay.text}</p>}
      {issue.reply && <p className="notice notice--done pre-wrap">設計師回覆：{issue.reply}</p>}
      {open && <WithdrawIssue token={token} issue={issue} onUpdated={onUpdated} />}
    </li>
  )
}

function IssueForm({ token, onUpdated, onClose }: UpdateProps & { onClose: () => void }) {
  const [description, setDescription] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [photosPending, setPhotosPending] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const signer = useSignerField()
  const field = useFieldError<'description'>()

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!description.trim()) {
      field.fail('description', '請寫發生什麼事')
      return
    }
    if (!signer.name.trim()) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      onUpdated(await api.submitCrewIssue(token, { name: signer.name.trim(), description: description.trim(), waiting, photoIds }))
      signer.remember(signer.name)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form className="stack no-print" onSubmit={handleSubmit} aria-label="回報現場問題">
      <label className="field">
        <span>發生什麼事</span>
        <textarea
          {...field.control('description')}
          className="input"
          rows={3}
          value={description}
          maxLength={maxCrewIssueText}
          onChange={(e) => {
            setDescription(e.target.value)
            field.clear('description')
          }}
          placeholder="例：浴室牆內有漏水，水管位置跟圖不同"
        />
      </label>
      <ErrorText id={field.errorId('description')} message={field.message('description')} />
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => api.uploadCrewIssuePhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxCrewIssuePhotos))}
        disabled={photoIds.length >= maxCrewIssuePhotos}
        addLabel={`拍照（最多 ${maxCrewIssuePhotos} 張）`}
        alt="現場問題照片"
        waitingAction="送出"
      />
      <label className="checkbox">
        <input type="checkbox" checked={waiting} onChange={(e) => setWaiting(e.target.checked)} />
        先停下來等你回覆
      </label>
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

export function CrewIssueEntry({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  const [reporting, setReporting] = useState(false)
  const [sent, setSent] = useState(false)
  if (reporting) {
    return (
      <IssueForm
        token={token}
        onUpdated={(view) => {
          setSent(true)
          onUpdated(view)
        }}
        onClose={() => setReporting(false)}
      />
    )
  }
  return (
    <>
      {sent && (
        <p className="notice notice--done" role="status">
          已送給設計師，回覆會出現在下面的 <a href={`#${issuesTitleId}`}>「現場問題」</a>
        </p>
      )}
      <button type="button" className="button button--secondary button--large button--block no-print" onClick={() => setReporting(true)}>
        回報現場問題
      </button>
    </>
  )
}

function CrewIssues({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  const issues = crew.issues ?? []
  const done = crew.doneAt !== null
  if (issues.length === 0 && !done) {
    return null
  }
  return (
    <ShareFold id={issuesTitleId} title="現場問題" meta={crewIssuesMeta(issues)} defaultOpen={!done}>
      {issues.length > 0 && (
        <ul className="group">
          {issues.map((issue) => (
            <IssueRow key={issue.id} token={token} issue={issue} onUpdated={onUpdated} />
          ))}
        </ul>
      )}
      {done && <CrewIssueEntry token={token} crew={crew} onUpdated={onUpdated} />}
    </ShareFold>
  )
}

export default CrewIssues
