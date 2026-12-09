import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { api, errorMessage, sharePhotoUrl } from '../api/client.ts'
import type { ChangeOrder, PaymentMilestone, ShareView } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import ItemsTable from '../components/ItemsTable.tsx'
import Money from '../components/Money.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import { formatDate, formatDateTime } from '../lib/format.ts'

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
      <header className="share-page__header">
        <h1>{view.case.name}</h1>
        {view.case.address && <p className="muted">{view.case.address}</p>}
      </header>
      {view.kind === 'quote' && view.quote && <QuoteView token={token} view={view} onUpdated={setView} />}
      {view.kind === 'change_order' && view.changeOrder && (
        <ChangeOrderView token={token} order={view.changeOrder} onUpdated={setView} />
      )}
      {view.kind === 'payment' && view.payment && <PaymentView payment={view.payment} />}
      {view.kind === 'progress' && view.progress && <ProgressView token={token} progress={view.progress} />}
      <button type="button" className="button button--secondary no-print" onClick={() => window.print()}>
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
      <h2>
        報價單（第 {quote.version} 版） <StatusBadge status={quote.status} />
      </h2>
      <ItemsTable items={quote.items} total={quote.total} />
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

function ChangeOrderView({ token, order, onUpdated }: UpdateProps & { order: ChangeOrder }) {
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
        變更單 #{order.number}：{order.title} <StatusBadge status={order.status} />
      </h2>
      {order.reason && <p className="pre-wrap">{order.reason}</p>}
      <ItemsTable items={order.items} total={order.total} />
      <div className="photo-grid">
        {order.photoIds.map((id) => (
          <img key={id} src={sharePhotoUrl(token, id)} alt="現場照片" loading="lazy" />
        ))}
      </div>
      {order.status === 'sent' && (
        <>
          <ConfirmForm
            label="我同意這份變更"
            hint={`同意後此變更 ${order.total >= 0 ? '追加' : '減少'}金額會計入合約。`}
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

function PaymentView({ payment }: { payment: PaymentMilestone }) {
  return (
    <section className="stack">
      <h2>請款通知</h2>
      <div className="card stack">
        <div className="row">
          <strong>{payment.name}</strong>
          <StatusBadge status={payment.status === 'overdue' ? 'requested' : payment.status} />
        </div>
        <p className="share-page__amount">
          <Money amount={payment.amount} />
        </p>
        {payment.requestedAt && <p className="muted">請款日 {formatDate(payment.requestedAt)}</p>}
        {payment.paidAt && <p className="notice">已於 {formatDate(payment.paidAt)} 收款，謝謝您。</p>}
      </div>
      <p className="hint">匯款資訊請以設計師在 LINE 提供的帳號為準。</p>
    </section>
  )
}

function ProgressView({ token, progress }: { token: string; progress: NonNullable<ShareView['progress']> }) {
  return (
    <section className="stack">
      <h2>付款進度</h2>
      <p>
        合約金額 <Money amount={progress.summary.contractTotal} />，已付 <Money amount={progress.summary.paidTotal} />
      </p>
      <ul className="list">
        {progress.payments.map((payment) => (
          <li key={payment.id} className="row">
            <span>
              {payment.name} <StatusBadge status={payment.status === 'overdue' ? 'requested' : payment.status} />
            </span>
            <Money amount={payment.amount} />
          </li>
        ))}
      </ul>
      {progress.changeOrders.length > 0 && (
        <>
          <h2>變更紀錄</h2>
          <ul className="list">
            {progress.changeOrders.map((order) => (
              <li key={order.id} className="row">
                <span>
                  #{order.number} {order.title} <StatusBadge status={order.status} />
                </span>
                <Money amount={order.total} />
              </li>
            ))}
          </ul>
        </>
      )}
      <h2>施工日誌</h2>
      {progress.siteLogs.length === 0 && <p className="muted">尚無日誌。</p>}
      <ul className="list">
        {progress.siteLogs.map((log) => (
          <li key={log.id} className="card stack">
            <strong>{log.logDate}</strong>
            <p className="pre-wrap">{log.summary}</p>
            <div className="photo-grid">
              {log.photoIds.map((id) => (
                <img key={id} src={sharePhotoUrl(token, id)} alt={`${log.logDate} 施工照片`} loading="lazy" />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

type ConfirmProps = {
  label: string
  hint: string
  onConfirm: (name: string) => Promise<ShareView>
  onUpdated: (view: ShareView) => void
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
