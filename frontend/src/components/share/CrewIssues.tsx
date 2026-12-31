import { useState, type FormEvent } from 'react'
import type { CrewIssueInput, ShareCrew, ShareCrewIssue, ShareView } from '../../api/types.ts'
import { applySituation, crewIssuePayTexts, crewIssueProgressHints, crewIssueProgressLabel, crewIssuesMeta, maxCrewIssuePhotos, maxCrewIssueText, pickedSituation, seePhotos, siteIssueSituations } from '../../lib/crewIssues.ts'
import { maxClaimAmount, parseClaimAmount } from '../../lib/crewClaims.ts'
import { formatDateTime, unbrokenMoney } from '../../lib/format.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'
import { crewShareApi } from '../../api/crewShare.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { useSharedSendOnce } from '../../lib/sharedPage.ts'
import { errorMessage } from '../../api/request.ts'

export const issuesTitleId = 'crew-issues-title'

function WithdrawIssue({ token, issue, onUpdated }: UpdateProps & { issue: ShareCrewIssue }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function withdraw() {
    setBusy(true)
    try {
      onUpdated(await crewShareApi.withdrawCrewIssue(token, issue.id), '✓ 已撤回')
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
  const label = crewIssueProgressLabel(issue)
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
      {issue.extraAmount && <strong>要加 {unbrokenMoney(issue.extraAmount)}</strong>}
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

type IssueFormProps = UpdateProps & { onClose: () => void; placeholder?: string; situations?: string[]; send?: (input: CrewIssueInput, key: string) => Promise<ShareView> }

export function IssueForm({ token, onUpdated, onClose, placeholder = '例：浴室牆內，水管往右 10 公分', situations = siteIssueSituations, send = (input, key) => crewShareApi.submitCrewIssue(token, input, key) }: IssueFormProps) {
  const [description, setDescription] = useState('')
  const [extra, setExtra] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [photosPending, setPhotosPending] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const signer = useSignerField()
  const field = useFieldError<'description' | 'extra'>()
  const sendOnce = useSharedSendOnce()
  const { ref: extraRef, ...extraControl } = field.control('extra')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const happened = description.trim() || (photoIds.length > 0 ? seePhotos : '')
    if (!happened) {
      field.fail('description', '請點一種情況、拍照，或寫發生什麼事')
      return
    }
    const extraAmount = extra.trim() === '' ? undefined : parseClaimAmount(extra)
    if (extraAmount === null) {
      field.fail('extra', `要加的錢請填 1 元到 ${unbrokenMoney(maxClaimAmount)}，不加錢就留空`)
      return
    }
    if (!signer.name.trim()) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      onUpdated(await sendOnce((key) => send({ name: signer.name.trim(), description: happened, waiting, photoIds, extraAmount }, key)), '✓ 已告訴設計師，回覆會寫在「現場問題」')
      signer.remember(signer.name)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit} aria-label="回報現場問題">
      <h2>回報現場問題</h2>
      <div className="chip-row" role="group" aria-label="哪一種情況">
        {situations.map((situation) => {
          const picked = pickedSituation(description, situations) === situation
          return (
            <button
              key={situation}
              type="button"
              className={`chip-link${picked ? ' chip-link--active' : ''}`}
              aria-pressed={picked}
              onClick={() => {
                setDescription(applySituation(description, situation, situations))
                field.clear('description')
              }}
            >
              {situation}
            </button>
          )
        })}
      </div>
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => crewShareApi.uploadCrewIssuePhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => {
          setPhotoIds((ids) => change(ids).slice(0, maxCrewIssuePhotos))
          field.clear('description')
        }}
        full={photoIds.length >= maxCrewIssuePhotos}
        addLabel={`拍照（最多 ${maxCrewIssuePhotos} 張）`}
        alt="現場問題照片"
        waitingAction="送出"
      />
      <label className="field">
        <span>發生什麼事{photoIds.length > 0 && '（選填）'}</span>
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
      <MoneyField
        {...extraControl}
        inputRef={extraRef}
        label="要加多少錢（選填）"
        value={extra}
        placeholder="例：3000"
        onChange={(text) => {
          setExtra(text)
          field.clear('extra')
        }}
      >
        <MoneyReading text={extra} explained={field.message('extra') !== ''} />
        <ErrorText id={field.errorId('extra')} message={field.message('extra')} />
      </MoneyField>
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

function CrewIssues({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  const issues = crew.issues ?? []
  if (issues.length === 0) {
    return null
  }
  return (
    <ShareFold icon={<CrewIcon shape="issues" />} id={issuesTitleId} title="現場問題" meta={crewIssuesMeta(issues)}>
      <ul className="group">
        {issues.map((issue) => (
          <IssueRow key={issue.id} token={token} issue={issue} onUpdated={onUpdated} />
        ))}
      </ul>
    </ShareFold>
  )
}

export default CrewIssues
