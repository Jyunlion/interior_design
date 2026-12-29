import { useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import type { ChangeOrder, ShareView, WorkCalendar } from '../../api/types.ts'
import { addWorkingDays } from '../../lib/workCalendar.ts'
import { maxSignerNameLength, useSignerName } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import ItemsTable from '../ItemsTable.tsx'
import Money from '../Money.tsx'
import SignatureImage from '../SignatureImage.tsx'
import ClientStatusBadge from './ClientStatusBadge.tsx'
import { changeOrderBillingText } from '../../lib/changeOrderBilling.ts'
import { changeOrderSummary, replyByText } from '../../lib/clientMessages.ts'
import { formatDate, formatDateTime, todayInTaipei, wholeAmounts, changeAmountText } from '../../lib/format.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import ConfirmForm from './ConfirmForm.tsx'
import DocumentLink from './DocumentLink.tsx'
import NextStep from './NextStep.tsx'
import PhotoLightbox from './PhotoLightbox.tsx'
import { itemTexts } from '../../lib/plainTerms.ts'
import PlainTerms from './PlainTerms.tsx'
import PrintSignatures from './PrintSignatures.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { shareSignatureUrl, sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay } from '../../lib/dateText.ts'
import { glideTo } from '../../lib/reveal.ts'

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
          <dd className="money">{changeAmountText(contract.otherApprovedChange)}</dd>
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

function scheduleAfter(order: ChangeOrder, finishOn: string, calendar?: WorkCalendar): string {
  if (order.status === 'approved') {
    return `，新的完工日 ${formatPlanDay(finishOn)}`
  }
  return `，同意後預計完工日延到 ${formatPlanDay(addWorkingDays(calendar, finishOn, order.extraDays))}`
}

function ScheduleImpact({ order, finishOn, calendar }: { order: ChangeOrder; finishOn?: string; calendar?: WorkCalendar }) {
  if (order.extraDays <= 0 || order.status === 'rejected') {
    return null
  }
  const after = finishOn ? scheduleAfter(order, finishOn, calendar) : ''
  return (
    <p className="notice">
      工期增加 {order.extraDays} 天{after}
    </p>
  )
}

type ChangeOrderViewProps = UpdateProps & {
  order: ChangeOrder
  contract?: ContractBeside
  finishOn?: string
  calendar?: WorkCalendar
  signatureSrc?: string
  readOnly?: boolean
}

function ReplyElsewhere({ order }: { order: ChangeOrder }) {
  return (
    <div className="notice notice--action stack no-print">
      <p>這份變更單還在等您回覆{!order.shareToken && '，請用設計師在 LINE 傳給您的「變更單簽認連結」同意或不同意'}。</p>
      {order.shareToken && (
        <DocumentLink className="button button--primary button--small" token={order.shareToken}>
          前往回覆
        </DocumentLink>
      )}
    </div>
  )
}

function DecisionSent({ order, finishOn }: { order: ChangeOrder; finishOn?: string }) {
  const extended = order.status === 'approved' && order.extraDays > 0 && finishOn
  return (
    <div className="notice notice--done decision-sent" role="status">
      <strong>已送出，設計師會收到通知</strong>
      {extended && <span>預計完工日改為 {formatDay(finishOn)}</span>}
    </div>
  )
}

function ChangeOrderView({ token, order, contract, finishOn, calendar, onUpdated, signatureSrc, readOnly = false }: ChangeOrderViewProps) {
  const confirm = useShareConfirm(token)
  const [mode, setMode] = useState<'approve' | 'reject'>('approve')
  const [name, setName, rememberName] = useSignerName()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const rejectForm = useRef<HTMLFormElement>(null)
  const top = useRef<HTMLElement>(null)
  const [submitted, setSubmitted] = useState(false)
  const billingText = wholeAmounts(changeOrderBillingText(order.total, order.status, order.billing))

  function handleDecided(view: ShareView) {
    setSubmitted(true)
    onUpdated(view)
    glideTo(top.current, { block: 'start' })
  }

  function startReject() {
    flushSync(() => setMode('reject'))
    glideTo(rejectForm.current, { block: 'start' })
  }

  async function handleReject(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    try {
      const view = await shareApi.rejectShare(token, name.trim(), reason)
      rememberName(name)
      handleDecided(view)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section ref={top} className="stack">
      {submitted && order.status !== 'sent' && <DecisionSent order={order} finishOn={finishOn} />}
      {order.status !== 'sent' && !readOnly && <NextStep />}
      <h2>
        #{order.number} {order.title}
      </h2>
      <p className="row">
        <span className="muted">開立日期 {formatDate(order.sentAt ?? order.createdAt)}</span>
        <ClientStatusBadge status={order.status} />
      </p>
      {order.reason && <p className="pre-wrap">{order.reason}</p>}
      {order.items.length > 0 && <p className="change-summary">{wholeAmounts(changeOrderSummary(order.items, order.total))}</p>}
      <ItemsTable items={order.items} total={order.total} tax={order.tax} change />
      <PlainTerms texts={order.items.flatMap(itemTexts)} />
      {contract && order.status !== 'rejected' && <ContractImpact order={order} contract={contract} />}
      {billingText && <p className="notice">{billingText}</p>}
      <ScheduleImpact order={order} finishOn={finishOn} calendar={calendar} />
      <PhotoLightbox urls={order.photoIds.map((id) => sharePhotoUrl(token, id))} alt="現場照片" />
      {order.status === 'sent' && readOnly && <ReplyElsewhere order={order} />}
      {order.status === 'sent' && !readOnly && (
        <>
          {order.replyBy && <p className="notice notice--warning">請{replyByText(order.replyBy, todayInTaipei())}回覆，以免影響工期</p>}
          <PrintSignatures />
          {mode === 'approve' ? (
            <>
              <ConfirmForm
                label="我同意這份變更"
                hint={`同意後合約${changeAmountText(order.total)}。`}
                requireSignature
                initialName={name}
                onNameChange={setName}
                onConfirm={confirm}
                onUpdated={handleDecided}
              />
              <button type="button" className="button button--danger-text no-print" onClick={startReject}>
                我不同意
              </button>
            </>
          ) : (
            <form ref={rejectForm} className="stack card no-print" onSubmit={handleReject} aria-label="不同意這份變更">
              <label className="field">
                <span>您的姓名</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
              </label>
              <label className="field">
                <span>不同意的原因</span>
                <textarea className="input" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <ErrorText message={error} />
              <button type="submit" className="button button--danger">
                送出不同意
              </button>
              <button type="button" className="button button--quiet" onClick={() => setMode('approve')}>
                改回同意
              </button>
            </form>
          )}
        </>
      )}
      {order.decidedBy && (
        <p className="notice">
          {order.decidedBy} 已於 {formatDateTime(order.decidedAt)} {order.status === 'approved' ? '同意' : '退回'}
          {order.rejectReason && `：${order.rejectReason}`}
        </p>
      )}
      {order.signed && <SignatureImage src={signatureSrc ?? shareSignatureUrl(token)} name={order.decidedBy} />}
    </section>
  )
}

export default ChangeOrderView
