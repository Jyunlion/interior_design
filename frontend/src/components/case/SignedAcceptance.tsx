import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { acceptanceApi } from '../../api/acceptance.ts'
import type { AcceptanceHold, AcceptanceRecord, CancelledAcceptance, Case } from '../../api/types.ts'
import { holdLine } from '../../lib/acceptance.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { revealMessage } from '../../lib/reveal.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import ChipField from '../ChipField.tsx'
import ErrorText from '../ErrorText.tsx'
import SignatureImage from '../SignatureImage.tsx'
import '../../styles/acceptance.css'
import '../../styles/list-cards.css'
import { signatureUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

const reasons = ['還沒做完就簽了', '不是業主本人簽的']
const sameReason = (choice: string, reason: string) => choice === reason.trim()

type Props = { caseData: Case; onChanged: () => void }

function SignedAcceptance({ caseData, onChanged }: Props) {
  const [record, setRecord] = useState<AcceptanceRecord>({ holds: [], cancelled: [] })
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  useFreshLoad(caseData.id, () => acceptanceApi.record(caseData.id), setRecord, () => undefined)

  const startCancelling = () =>
    void run(async () => {
      try {
        setRecord(await acceptanceApi.record(caseData.id))
        setError('')
        setCancelling(true)
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  return (
    <>
      {caseData.acceptedAt && (
        <>
          <p className="notice">
            {caseData.acceptedBy} 已於 {formatNearDateTime(caseData.acceptedAt)} 簽認驗收完成
          </p>
          {caseData.acceptanceSigned && <SignatureImage src={signatureUrl('acceptance', caseData.id)} name={caseData.acceptedBy} />}
          {!cancelling && !caseData.archivedAt && (
            <button type="button" className="button button--quiet button--small signed-acceptance__cancel" disabled={busy} onClick={startCancelling}>
              取消驗收
            </button>
          )}
          {cancelling && record.holds.length > 0 && <CannotCancel caseId={caseData.id} holds={record.holds} onClose={() => setCancelling(false)} />}
          {cancelling && record.holds.length === 0 && (
            <CancelForm
              caseId={caseData.id}
              onClose={() => setCancelling(false)}
              onCancelled={(kept) => {
                setCancelling(false)
                setRecord(kept)
                onChanged()
              }}
            />
          )}
        </>
      )}
      <ErrorText message={error} />
      {record.cancelled.length > 0 && <CancelledList cancelled={record.cancelled} />}
    </>
  )
}

function CannotCancel({ caseId, holds, onClose }: { caseId: number; holds: AcceptanceHold[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const lines = holds.map((hold) => holdLine(caseId, hold))
  const undoable = lines.every((line) => line.undoable)

  useEffect(() => revealMessage(box.current), [])

  return (
    <div ref={box} className="notice notice--warning stack" role="group" aria-label="不能取消驗收">
      <p>
        <strong>{undoable ? '先處理這些，才能取消驗收' : '驗收後已經往下走，不能取消'}</strong>
      </p>
      <ul className="work-left">
        {lines.map(({ text, link, path }) => (
          <li key={text}>
            <span>{text}</span>
            {path && (
              <Link className="button button--secondary button--small" to={path}>
                {link}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {!undoable && <p>還要修的地方，記在下面的「缺失」。</p>}
      <button type="button" className="button button--secondary button--small" onClick={onClose}>
        關閉
      </button>
    </div>
  )
}

function CancelForm({ caseId, onClose, onCancelled }: { caseId: number; onClose: () => void; onCancelled: (record: AcceptanceRecord) => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const field = useFieldError<'reason'>()
  const { form } = useKeepTyping<HTMLDivElement>({ value: reason, what: '取消驗收的原因' })

  useEffect(() => revealMessage(form.current), [form])

  const cancel = () =>
    void run(async () => {
      if (!reason.trim()) {
        field.fail('reason', '請選或寫下原因')
        return
      }
      try {
        onCancelled(await acceptanceApi.cancel(caseId, reason))
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  return (
    <div ref={form} className="notice notice--warning stack" role="alertdialog" aria-label="取消驗收">
      <p>
        <strong>取消驗收？</strong>
      </p>
      <p>案件會回到驗收前，保固和保留款停止計算，業主手上的連結會失效，要再傳一次才能重簽。原本的簽名會留在這裡。</p>
      <div ref={field.control('reason').ref} tabIndex={-1}>
        <ChipField
          label="原因"
          value={reason}
          choices={reasons}
          ready
          placeholder="例：客廳油漆還沒補"
          matches={sameReason}
          onChange={(value) => {
            setReason(value)
            field.clear('reason')
          }}
        />
      </div>
      <ErrorText id={field.errorId('reason')} message={field.message('reason')} />
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={onClose}>
          先不取消
        </button>
        <button type="button" className="button button--danger button--small" disabled={busy} onClick={cancel}>
          確定取消驗收
        </button>
      </div>
    </div>
  )
}

function CancelledList({ cancelled }: { cancelled: CancelledAcceptance[] }) {
  return (
    <details className="fold-list">
      <summary>取消過的驗收（{cancelled.length}）</summary>
      <ul className="group">
        {cancelled.map(({ id, acceptedBy, acceptedAt, cancelledAt, reason, signature }) => (
          <li key={id} className="group__item">
            <span className="group__title">
              {acceptedBy} {formatNearDateTime(acceptedAt)} 簽認
            </span>
            <span className="muted">
              {formatNearDateTime(cancelledAt)} 取消：{reason}
            </span>
            {signature && <SignatureImage src={signature} name={acceptedBy} />}
          </li>
        ))}
      </ul>
    </details>
  )
}

export default SignedAcceptance
