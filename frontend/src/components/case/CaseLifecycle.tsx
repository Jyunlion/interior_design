import { useState } from 'react'
import type { Case } from '../../api/types.ts'
import { forgetCase } from '../../lib/recents.ts'
import ErrorText from '../ErrorText.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { casesApi } from '../../api/cases.ts'
import { errorMessage } from '../../api/request.ts'
import { unpaidMoney, type UnpaidMoney } from '../../lib/unpaidMoney.ts'
import UnpaidMoneyNotice from './UnpaidMoneyNotice.tsx'

const deleteConfirmWord = '刪除'

type Props = {
  caseData: Case
  onChanged: (updated: Case) => void
  onDeleted: () => void
}

function CaseLifecycle({ caseData, onChanged, onDeleted }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unpaid, setUnpaid] = useState<UnpaidMoney | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [confirmText, setConfirmText] = useState('')

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const archive = () =>
    run(async () => {
      const archived = await casesApi.archiveCase(caseData.id)
      setUnpaid(null)
      onChanged(archived)
    })
  const checkThenArchive = () =>
    run(async () => {
      const left = unpaidMoney(await casePageApi.listPayments(caseData.id), caseData.summary.contractTotal + (caseData.summary.refundedTotal ?? 0))
      if (left.asked + left.notAsked > 0) {
        setUnpaid(left)
      } else {
        await archive()
      }
    })
  const restore = () => run(async () => onChanged(await casesApi.unarchiveCase(caseData.id)))
  const remove = () =>
    run(async () => {
      await casesApi.deleteCase(caseData.id)
      forgetCase(caseData.id)
      onDeleted()
    })

  if (!caseData.archivedAt) {
    return (
      <section className="stack">
        <ErrorText message={error} />
        {unpaid ? (
          <UnpaidMoneyNotice caseId={caseData.id} unpaid={unpaid}>
            <button type="button" className="button button--danger-text" disabled={busy} onClick={archive}>
              仍要封存
            </button>
          </UnpaidMoneyNotice>
        ) : (
          <button type="button" className="button button--danger-text button--block" disabled={busy} onClick={checkThenArchive}>
            封存案件
          </button>
        )}
        <p className="hint">從列表隱藏，隨時可以還原。封存後才能永久刪除。</p>
      </section>
    )
  }

  const signedCount = caseData.summary.signedDocumentsCount
  return (
    <section className="stack">
      <ErrorText message={error} />
      {caseData.archiveReason && <p>暫不進行的原因：{caseData.archiveReason}</p>}
      <div className="button-row">
        <button type="button" className="button button--secondary" disabled={busy} onClick={restore}>
          還原案件
        </button>
        {!confirming && (
          <button type="button" className="button button--danger-text" disabled={busy} onClick={() => setConfirming(true)}>
            永久刪除
          </button>
        )}
      </div>
      {confirming && (
        <div className="stack notice notice--danger">
          <p>永久刪除會清除這個案件的報價、變更單、請款紀錄、施工日誌與所有照片，業主手上的分享連結也會失效，刪除後無法復原。</p>
          {signedCount > 0 && (
            <p className="text-danger">
              <strong>注意：此案件有 {signedCount} 份業主已確認或簽認的報價／變更單。</strong>
              這些是與業主的約定紀錄，建議先用上方「下載」把案件資料留存後再刪除。
            </p>
          )}
          <label className="field">
            <span>請輸入「{deleteConfirmWord}」確認</span>
            <input className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          </label>
          <div className="button-row">
            <button
              type="button"
              className="button button--danger"
              disabled={busy || confirmText.trim() !== deleteConfirmWord}
              onClick={remove}
            >
              確定永久刪除
            </button>
            <button
              type="button"
              className="button button--secondary"
              disabled={busy}
              onClick={() => {
                setConfirming(false)
                setConfirmText('')
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export default CaseLifecycle
