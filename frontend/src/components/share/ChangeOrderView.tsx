import { useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl, shareSignatureUrl, thumbUrl } from '../../api/client.ts'
import type { ChangeOrder, ShareView } from '../../api/types.ts'
import { useSignerName } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import ItemsTable from '../ItemsTable.tsx'
import Money from '../Money.tsx'
import SignatureImage from '../SignatureImage.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { changeAmountText } from '../../lib/clientMessages.ts'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { addDays, formatDay } from '../../lib/schedule.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

type ContractBeside = NonNullable<ShareView['contract']>

function changeKindLabel(total: number): string {
  return total < 0 ? '本變更單減少' : '本變更單追加'
}

function ContractImpact({ order, contract }: { order: ChangeOrder; contract: ContractBeside }) {
  const after = contract.quoteTotal + contract.otherApprovedChange + order.total
  return (
    <dl className="figure-list" aria-label="對合約金額的影響">
      <div>
        <dt>原報價</dt>
        <dd>
          <Money amount={contract.quoteTotal} />
        </dd>
      </div>
      {contract.otherApprovedChange !== 0 && (
        <div>
          <dt>之前已同意的追加減</dt>
          <dd>
            <Money amount={contract.otherApprovedChange} />
          </dd>
        </div>
      )}
      <div>
        <dt>{changeKindLabel(order.total)}</dt>
        <dd>
          <Money amount={Math.abs(order.total)} />
        </dd>
      </div>
      <div className="figure-list__total">
        <dt>{order.status === 'approved' ? '目前合約金額' : '同意後合約金額'}</dt>
        <dd>
          <Money amount={after} />
        </dd>
      </div>
    </dl>
  )
}

function ScheduleImpact({ order, finishOn }: { order: ChangeOrder; finishOn?: string }) {
  if (order.extraDays <= 0 || order.status === 'rejected') {
    return null
  }
  const after = finishOn && order.status === 'sent' ? `，同意後預計完工日延到 ${formatPlanDay(addDays(finishOn, order.extraDays))}` : ''
  return (
    <p className="notice">
      工期增加 {order.extraDays} 天{after}
    </p>
  )
}

function ChangeOrderView({ token, order, contract, finishOn, onUpdated }: UpdateProps & { order: ChangeOrder; contract?: ContractBeside; finishOn?: string }) {
  const [rejecting, setRejecting] = useState(false)
  const [name, setName, rememberName] = useSignerName()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  async function handleReject(event: FormEvent) {
    event.preventDefault()
    try {
      const view = await api.rejectShare(token, name, reason)
      rememberName(name)
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section className="stack">
      <h2>
        #{order.number} {order.title}
      </h2>
      <p className="row">
        <span className="muted">開立日期 {formatDate(order.sentAt ?? order.createdAt)}</span>
        <StatusBadge status={order.status} />
      </p>
      {order.reason && <p className="pre-wrap">{order.reason}</p>}
      <ItemsTable items={order.items} total={order.total} />
      {contract && order.status !== 'rejected' && <ContractImpact order={order} contract={contract} />}
      <ScheduleImpact order={order} finishOn={finishOn} />
      <div className="photo-grid">
        {order.photoIds.map((id) => (
          <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
            <img src={thumbUrl(sharePhotoUrl(token, id))} alt="現場照片" loading="lazy" />
          </a>
        ))}
      </div>
      {order.status === 'sent' && (
        <>
          {order.replyBy && <p className="notice notice--warning">請於 {formatDay(order.replyBy)}前回覆，以免影響工期</p>}
          <ConfirmForm
            label="我同意這份變更"
            hint={`同意後合約${changeAmountText(order.total)}。`}
            requireSignature
            onConfirm={(confirmName, signature) => api.confirmShare(token, confirmName, { signature })}
            onUpdated={onUpdated}
          />
          {rejecting ? (
            <form className="stack card" onSubmit={handleReject}>
              <label className="field">
                <span>您的姓名</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </label>
              <label className="field">
                <span>不同意的原因</span>
                <textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <ErrorText message={error} />
              <button type="submit" className="button button--danger">
                送出不同意
              </button>
            </form>
          ) : (
            <button type="button" className="button button--danger-text no-print" onClick={() => setRejecting(true)}>
              我不同意
            </button>
          )}
        </>
      )}
      {order.decidedBy && (
        <p className="notice">
          {order.decidedBy} 已於 {formatDateTime(order.decidedAt)}
          {order.status === 'approved' ? '同意' : '退回'}
          {order.rejectReason && `：${order.rejectReason}`}
        </p>
      )}
      {order.signed && <SignatureImage src={shareSignatureUrl(token)} name={order.decidedBy} />}
    </section>
  )
}

export default ChangeOrderView
