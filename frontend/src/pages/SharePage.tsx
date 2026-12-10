import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { api, errorMessage, sharePhotoUrl } from '../api/client.ts'
import type { ChangeOrder, PaymentMilestone, ShareView, Studio } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import ItemsTable from '../components/ItemsTable.tsx'
import AdjustmentList from '../components/AdjustmentList.tsx'
import BankAccount from '../components/BankAccount.tsx'
import Money from '../components/Money.tsx'
import QuoteTerms from '../components/QuoteTerms.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import StudioFooter from '../components/StudioFooter.tsx'
import TapeMeasure from '../components/TapeMeasure.tsx'
import { formatDate, formatDateTime, runningTotals } from '../lib/format.ts'
import { formatDayRange } from '../lib/schedule.ts'

const kindLabels: Record<ShareView['kind'], string> = {
  quote: '報價單',
  change_order: '變更單',
  payment: '請款通知',
  progress: '施工進度與付款紀錄',
  acceptance: '驗收缺失與改善進度',
}

function SharePage() {
  const token = useParams().token ?? ''
  const [view, setView] = useState<ShareView | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .getShare(token)
      .then(setView)
      .catch((failure) => setError(errorMessage(failure)))
  }, [token])

  if (!view) {
    return (
      <main className="page page--narrow">
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  return (
    <main className="page share-page">
      <header className="doc-header">
        <p className="doc-header__kind">
          {view.studio?.name && `${view.studio.name}・`}
          {kindLabels[view.kind]}
        </p>
        <h1>{view.case.name}</h1>
        {view.case.address && <p className="muted">{view.case.address}</p>}
      </header>
      {view.kind === 'quote' && view.quote && <QuoteView token={token} view={view} onUpdated={setView} />}
      {view.kind === 'change_order' && view.changeOrder && (
        <ChangeOrderView token={token} order={view.changeOrder} contract={view.contract} onUpdated={setView} />
      )}
      {view.kind === 'payment' && view.payment && <PaymentView payment={view.payment} studio={view.studio} />}
      {view.kind === 'progress' && view.progress && <ProgressView token={token} progress={view.progress} />}
      {view.kind === 'acceptance' && view.acceptance && (
        <AcceptanceView token={token} acceptance={view.acceptance} onUpdated={setView} />
      )}
      {view.studio && <StudioFooter studio={view.studio} />}
      <button type="button" className="button button--quiet no-print" onClick={() => window.print()}>
        列印／存成 PDF
      </button>
    </main>
  )
}

type UpdateProps = { token: string; onUpdated: (view: ShareView) => void }

function QuoteView({ token, view, onUpdated }: UpdateProps & { view: ShareView }) {
  const quote = view.quote!
  return (
    <section className="stack">
      <p className="row">
        <span>
          第 {quote.version} 版・報價日期 {formatDate(quote.sentAt ?? quote.createdAt)}
        </span>
        <StatusBadge status={quote.status} />
      </p>
      <ItemsTable items={quote.items} total={quote.total} discount={quote.discount} />
      {quote.terms && <QuoteTerms terms={quote.terms} />}
      {quote.status === 'sent' && (
        <ConfirmForm
          label="我確認這份報價"
          hint="確認後報價會鎖定，之後若有追加減會另開變更單請您同意。"
          onConfirm={(name) => api.confirmShare(token, name)}
          onUpdated={onUpdated}
        />
      )}
      {quote.status === 'confirmed' && (
        <p className="notice">
          {quote.confirmedBy} 已於 {formatDateTime(quote.confirmedAt)} 確認
        </p>
      )}
    </section>
  )
}

type ContractBeside = NonNullable<ShareView['contract']>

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
        <dt>本變更單</dt>
        <dd>
          <Money amount={order.total} />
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

function ChangeOrderView({ token, order, contract, onUpdated }: UpdateProps & { order: ChangeOrder; contract?: ContractBeside }) {
  const [rejecting, setRejecting] = useState(false)
  const [name, setName] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  async function handleReject(event: FormEvent) {
    event.preventDefault()
    try {
      onUpdated(await api.rejectShare(token, name, reason))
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
      <div className="photo-grid">
        {order.photoIds.map((id) => (
          <img key={id} src={sharePhotoUrl(token, id)} alt="現場照片" loading="lazy" />
        ))}
      </div>
      {order.status === 'sent' && (
        <>
          <ConfirmForm
            label="我同意這份變更"
            hint={`同意後此變更${order.total >= 0 ? '追加' : '減少'}的金額會計入合約。`}
            onConfirm={(confirmName) => api.confirmShare(token, confirmName)}
            onUpdated={onUpdated}
          />
          {rejecting ? (
            <form className="stack card" onSubmit={handleReject}>
              <label className="field">
                <span>您的姓名</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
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
    </section>
  )
}

function PaymentView({ payment, studio }: { payment: PaymentMilestone; studio?: Studio }) {
  return (
    <section className="stack">
      <div className="card stack">
        <div className="row">
          <strong>{payment.name}</strong>
          <StatusBadge status={payment.status === 'overdue' ? 'requested' : payment.status} />
        </div>
        <p className="share-page__amount">
          <Money amount={payment.amount} />
        </p>
        <AdjustmentList adjustments={payment.adjustments} />
        {payment.requestedAt && <p className="muted">請款日 {formatDate(payment.requestedAt)}</p>}
        {payment.paidAt && <p className="notice">已於 {formatDate(payment.paidAt)} 收款，謝謝您。</p>}
      </div>
      {payment.status !== 'paid' && <BankAccount studio={studio} />}
    </section>
  )
}

function ProgressView({ token, progress }: { token: string; progress: NonNullable<ShareView['progress']> }) {
  const shownStatus = (status: string) => (status === 'overdue' ? 'requested' : status)
  return (
    <section className="stack">
      {progress.upcoming.length > 0 && (
        <>
          <h2>接下來兩週進場</h2>
          <ul className="group">
            {progress.upcoming.map((item, index) => (
              <li key={`${item.trade}-${item.startsOn}-${index}`} className="group__item">
                <div className="row">
                  <span className="group__title">{item.trade}</span>
                  <span className="muted">{formatDayRange(item.startsOn, item.endsOn)}</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2>付款進度</h2>
      <TapeMeasure
        total={progress.summary.contractTotal}
        filled={progress.summary.paidTotal}
        label="已付"
        marks={runningTotals(progress.payments.slice(0, -1).map((payment) => payment.amount))}
      />
      <ol className="group timeline">
        {progress.payments.map((payment) => (
          <li key={payment.id} className={`timeline__step timeline__step--${payment.status === 'paid' ? 'paid' : 'pending'}`}>
            <div className="group__item">
              <div className="row">
                <span>
                  {payment.name} <StatusBadge status={shownStatus(payment.status)} />
                </span>
                <Money amount={payment.amount} />
              </div>
            </div>
          </li>
        ))}
      </ol>
      {progress.changeOrders.length > 0 && (
        <>
          <h2>變更紀錄</h2>
          <ul className="group">
            {progress.changeOrders.map((order) => (
              <li key={order.id} className="group__item">
                <div className="row">
                  <span className="group__title">
                    #{order.number} {order.title}
                  </span>
                  <Money amount={order.total} />
                </div>
                <span>
                  <StatusBadge status={order.status} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2>施工日誌</h2>
      {progress.siteLogs.length === 0 && <p className="empty">尚無日誌。</p>}
      {progress.siteLogs.length > 0 && (
        <ul className="group">
          {progress.siteLogs.map((log) => (
            <li key={log.id} className="group__item">
              <strong>{log.logDate}</strong>
              <p className="pre-wrap">{log.summary}</p>
              {log.photoIds.length > 0 && (
                <div className="photo-grid">
                  {log.photoIds.map((id) => (
                    <img key={id} src={sharePhotoUrl(token, id)} alt={`${log.logDate} 施工照片`} loading="lazy" />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

type ConfirmProps = {
  label: string
  hint: string
  onConfirm: (name: string) => Promise<ShareView>
  onUpdated: (view: ShareView) => void
}

function AcceptanceView({ token, acceptance, onUpdated }: UpdateProps & { acceptance: NonNullable<ShareView['acceptance']> }) {
  const open = acceptance.items.filter((item) => item.status === 'open')
  return (
    <section className="stack">
      {acceptance.items.length === 0 && <p className="muted">目前沒有登記的缺失。</p>}
      {acceptance.items.length > 0 && (
        <p className="muted">
          共 {acceptance.items.length} 項，已改善 {acceptance.items.length - open.length} 項
        </p>
      )}
      <ul className="group">
        {acceptance.items.map((item) => (
          <li key={item.id} className={`group__item punch-item${item.status === 'fixed' ? ' punch-item--fixed' : ''}`}>
            <div className="row">
              <span className="group__title">{[item.location, item.trade].filter(Boolean).join('・') || '缺失'}</span>
              <span className={`badge ${item.status === 'fixed' ? 'badge--paid' : 'badge--warning'}`}>
                {item.status === 'fixed' ? '已改善' : '待改善'}
              </span>
            </div>
            <p className="pre-wrap punch-item__text">{item.description}</p>
            {item.photoIds.length > 0 && (
              <div className="photo-grid">
                {item.photoIds.map((id) => (
                  <img key={id} src={sharePhotoUrl(token, id)} alt="缺失照片" loading="lazy" />
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {acceptance.acceptedAt ? (
        <p className="notice">
          {acceptance.acceptedBy} 已於 {formatDateTime(acceptance.acceptedAt)} 簽認驗收完成
        </p>
      ) : open.length > 0 ? (
        <p className="hint">還有 {open.length} 項待改善，全部完成後可以在這裡簽認驗收。</p>
      ) : (
        <ConfirmForm
          label="我確認驗收完成"
          hint="確認後代表您已檢查完工狀況並同意點交，保固期從今天開始計算。"
          onConfirm={(name) => api.confirmShare(token, name)}
          onUpdated={onUpdated}
        />
      )}
    </section>
  )
}

function ConfirmForm({ label, hint, onConfirm, onUpdated }: ConfirmProps) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      onUpdated(await onConfirm(name.trim()))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit}>
      <p className="hint">{hint}</p>
      <label className="field">
        <span>您的姓名</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </label>
      <ErrorText message={error} />
      <button type="submit" className="button button--primary" disabled={busy}>
        {label}
      </button>
    </form>
  )
}

export default SharePage
