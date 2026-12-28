import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { CrewAssignment, CrewWorkOrder, CrewWorkOrderInput, WorkOrderLine } from '../../api/types.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatShortDateTime, unbrokenMoney } from '../../lib/format.ts'
import { revealMessage, revealWhenSettled } from '../../lib/reveal.ts'
import { baseOrderConfirmed, currentWorkOrders, designerOrderTitle, draftForm, editForm, extraForm, extrasHint, orderStatus, type WorkOrderForm as Form } from '../../lib/workOrders.ts'
import ErrorText from '../ErrorText.tsx'
import WorkOrderContent from '../WorkOrderContent.tsx'
import { WorkOrderForm } from './lazyWorkOrder.ts'
import { useIdlePreload } from '../../lib/useIdlePreload.ts'
import { workOrdersApi } from '../../api/workOrders.ts'
import { errorMessage } from '../../api/request.ts'
import { materialsText } from '../../lib/workOrderText.ts'

type Run = (action: () => Promise<unknown>) => Promise<boolean>

type Props = { assignment: CrewAssignment; who: string; run: Run; startsOpen: boolean; offered: boolean; asking: boolean; onSaved: (saved: CrewAssignment) => void; onSend: () => void }

type Editing = { form: Form; source: string; remark: string; confirmed: boolean }

type OrderProps = { order: CrewWorkOrder; earlier: CrewWorkOrder[]; assignment: CrewAssignment; who: string; busy: boolean; onEdit: () => void; onWithdraw: () => void }

function EarlierVersion({ order }: { order: CrewWorkOrder }) {
  return (
    <details className="work-order-earlier">
      <summary>
        之前確認的 {unbrokenMoney(order.total)}（{order.confirmedAt && formatShortDateTime(order.confirmedAt).split(' ')[0]}）
      </summary>
      <WorkOrderContent order={order} />
    </details>
  )
}

function OrderFold({ order, earlier, assignment, who, busy, onEdit, onWithdraw }: OrderProps) {
  const [withdrawing, setWithdrawing] = useState(false)
  const status = orderStatus(order)
  const title = designerOrderTitle(order)
  return (
    <li className="work-order-card">
      <details className="work-order-card__details">
        <summary>
          <span className="work-order-card__head">
            <strong>
              {title} {unbrokenMoney(order.total)}
            </strong>
            <span className="muted">{materialsText(order.withMaterials)}</span>
          </span>
          <span className={status.tone === 'muted' ? 'muted' : `crew-status crew-status--${status.tone}`}>{status.text}</span>
        </summary>
        <WorkOrderContent order={order} visit={assignment} />
        {earlier.map((version) => (
          <EarlierVersion key={version.id} order={version} />
        ))}
        {withdrawing ? (
          <div className="notice notice--warning stack" role="alertdialog" aria-label={`收回${title}`}>
            <p>
              收回這份{title}？{who}的連結上會看不到這份。{earlier.length > 0 ? '之前確認的那份照舊。' : assignment.agreedPay && order.series === 0 ? `議定工錢維持 ${unbrokenMoney(assignment.agreedPay)}。` : ''}
            </p>
            <div className="button-row button-row--split">
              <button type="button" className="button button--secondary button--small" onClick={() => setWithdrawing(false)}>
                不收回
              </button>
              <button type="button" className="button button--danger button--small" disabled={busy} onClick={onWithdraw}>
                確定收回
              </button>
            </div>
          </div>
        ) : (
          <div className="button-row">
            <button type="button" className="button button--secondary button--small" aria-label={`修改${title}`} disabled={busy} onClick={onEdit}>
              修改
            </button>
            {!order.confirmedAt && (
              <button type="button" className="button button--quiet button--small" aria-label={`收回${title}`} disabled={busy} onClick={() => setWithdrawing(true)}>
                收回
              </button>
            )}
          </div>
        )}
      </details>
      {order.objectedAt && !order.confirmedAt && (
        <div className="notice notice--warning stack">
          <p className="pre-wrap">
            {order.objectedBy} {formatShortDateTime(order.objectedAt)} 說：「{order.objection}」
          </p>
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={onEdit}>
            改{title}
          </button>
        </div>
      )}
    </li>
  )
}

function CrewWorkOrders({ assignment, who, run, startsOpen, offered, asking, onSaved, onSend }: Props) {
  const orders = currentWorkOrders(assignment.workOrders)
  const extras = assignment.workOrderExtras ?? []
  const base = orders.find((order) => order.series === 0)
  const agreed = baseOrderConfirmed(assignment.workOrders)
  useIdlePreload(WorkOrderForm)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const box = useRef<HTMLElement>(null)
  const question = useRef<HTMLDivElement>(null)
  const mustDecide = asking && extras.length > 0
  const { id, dayRate } = assignment
  const mayStart = orders.length === 0 && !dayRate
  const autoStart = useRef(startsOpen && mayStart)

  const open = useCallback((next: Editing) => {
    setError('')
    setEditing(next)
    requestAnimationFrame(() => box.current && revealWhenSettled(box.current))
  }, [])

  const start = useCallback(async () => {
    setBusy(true)
    try {
      const draft = await workOrdersApi.draft(id)
      open({ form: draftForm(draft), source: draft.quotedAt ? `已帶入${who} ${monthDay(draft.quotedAt)} 的報價，可以改。` : '', remark: draft.quoteRemark, confirmed: false })
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }, [id, who, open])

  useEffect(() => {
    if (autoStart.current) {
      autoStart.current = false
      void start()
    }
  }, [start])

  useEffect(() => {
    if (mustDecide) {
      revealMessage(question.current)
    }
  }, [mustDecide])

  function edit(order: CrewWorkOrder, added: WorkOrderLine[] = []) {
    open({ form: editForm(order, added), source: added.length > 0 ? '變更單的項目已經加在最下面，請填單價或改總價。' : '', remark: '', confirmed: order.confirmedAt !== null })
  }

  function addExtras(lines: WorkOrderLine[]) {
    if (!base) {
      return
    }
    if (agreed) {
      open({ form: extraForm(base, lines), source: '', remark: '', confirmed: false })
    } else {
      edit(base, lines)
    }
  }

  async function save(input: CrewWorkOrderInput): Promise<string> {
    let saved: CrewAssignment
    try {
      saved = await workOrdersApi.save(id, input)
    } catch (failure) {
      return errorMessage(failure)
    }
    await run(() => Promise.resolve())
    setEditing(null)
    onSaved(saved)
    return ''
  }

  async function act(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true)
    const done = await run(action)
    setBusy(false)
    return done
  }

  async function skipExtras() {
    const skipped = await act(() => workOrdersApi.skip(id, extras.map((line) => line.sourceKey)))
    if (skipped && mustDecide) {
      onSend()
    }
  }

  if (editing) {
    return (
      <section ref={box} className="work-orders">
        <Suspense fallback={<p className="muted">載入中…</p>}>
          <WorkOrderForm initial={editing.form} who={who} source={editing.source} sourceRemark={editing.remark} confirmed={editing.confirmed} pasteFor={editing.form.extra || editing.confirmed ? undefined : { caseId: assignment.caseId, trade: assignment.trade, crewName: assignment.crewName }} onSave={save} onCancel={() => setEditing(null)} />
        </Suspense>
      </section>
    )
  }

  if (mayStart) {
    return (
      offered && (
        <section className="work-orders">
          <button type="button" className="button button--quiet button--small work-orders__start" disabled={busy} aria-label={`做發包單：${who}`} onClick={() => void start()}>
            做發包單<span aria-hidden="true"> ›</span>
          </button>
          <ErrorText message={error} />
        </section>
      )
    )
  }

  const hint = extrasHint(extras)
  return (
    orders.length > 0 && (
      <section ref={box} className="work-orders stack" aria-label={`${who}的發包單`}>
        <ul className="work-orders__list">
          {orders.map((order) => (
            <OrderFold
              key={order.id}
              order={order}
              earlier={(assignment.workOrders ?? []).filter((version) => version.series === order.series && version.id !== order.id && version.confirmedAt)}
              assignment={assignment}
              who={who}
              busy={busy}
              onEdit={() => edit(order)}
              onWithdraw={() => void act(() => workOrdersApi.withdraw(id, order.id))}
            />
          ))}
        </ul>
        {extras.length > 0 && (
          <div ref={question} className="notice notice--warning stack work-orders__extras" role={mustDecide ? 'alert' : 'group'} aria-label="還沒加進發包單的項目">
            <p>
              <strong>{hint.title}</strong>
            </p>
            <ul>
              {hint.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {mustDecide && <p>先決定怎麼算，再傳給師傅。</p>}
            <p className="muted">沒加的話，師傅會看到「不在這張發包單，工錢另議」；按「不用加」，師傅會看到「不另計工錢」。</p>
            <div className="button-row">
              <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => addExtras(extras)}>
                加進發包單
              </button>
              {mustDecide && (
                <button type="button" className="button button--secondary button--small" disabled={busy} onClick={onSend}>
                  工錢另議，先傳
                </button>
              )}
              <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void skipExtras()}>
                不用加
              </button>
            </div>
          </div>
        )}
        {agreed && extras.length === 0 && (
          <button type="button" className="button button--quiet button--small work-orders__start" disabled={busy} onClick={() => addExtras([])}>
            ＋ 另外加一筆追加
          </button>
        )}
      </section>
    )
  )
}

export default CrewWorkOrders
