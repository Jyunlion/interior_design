import { useState, type FormEvent } from 'react'
import type { CrewIssueInput, ShareCrew, ShareCrewIssue, ShareView } from '../../api/types.ts'
import { crewIssuePayTexts, crewIssueProgressHints, crewIssueProgressLabels, crewIssuesMeta, maxCrewIssuePhotos, maxCrewIssueText } from '../../lib/crewIssues.ts'
import { formatDateTime } from '../../lib/format.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import FoldLink from './FoldLink.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'
import { crewShareApi } from '../../api/crewShare.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'

export const issuesTitleId = 'crew-issues-title'

function WithdrawIssue({ token, issue, onUpdated }: UpdateProps & { issue: ShareCrewIssue }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function withdraw() {
    setBusy(true)
    try {
      onUpdated(await crewShareApi.withdrawCrewIssue(token, issue.id))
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
      <PhotoLinks ids={issue.photoIds} srcFor={(id) => sharePhotoUrl(token, id)} alt="現場問題照片" />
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

type IssueFormProps = UpdateProps & { onClose: () => void; placeholder?: string; send?: (input: CrewIssueInput) => Promise<ShareView> }

export function IssueForm({ token, onUpdated, onClose, placeholder = '例：浴室牆內有漏水，水管位置跟圖不同', send = (input) => crewShareApi.submitCrewIssue(token, input) }: IssueFormProps) {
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
      onUpdated(await send({ name: signer.name.trim(), description: description.trim(), waiting, photoIds }))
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
          placeholder={placeholder}
        />
      </label>
      <ErrorText id={field.errorId('description')} message={field.message('description')} />
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => crewShareApi.uploadCrewIssuePhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxCrewIssuePhotos))}
        full={photoIds.length >= maxCrewIssuePhotos}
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

export function CrewIssueEntry({ token, onUpdated }: UpdateProps) {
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
          已送給設計師，回覆會出現在下面的 <FoldLink to={issuesTitleId}>「現場問題」</FoldLink>
        </p>
      )}
      <button type="button" className="button button--secondary button--block no-print" onClick={() => setReporting(true)}>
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
    <ShareFold id={issuesTitleId} title="現場問題" meta={crewIssuesMeta(issues)}>
      {issues.length > 0 && (
        <ul className="group">
          {issues.map((issue) => (
            <IssueRow key={issue.id} token={token} issue={issue} onUpdated={onUpdated} />
          ))}
        </ul>
      )}
      {done && <CrewIssueEntry token={token} onUpdated={onUpdated} />}
    </ShareFold>
  )
}

export default CrewIssues
