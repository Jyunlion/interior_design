import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api } from '../../api/client.ts'
import type { Case, ChangeOrder, LinkState } from '../../api/types.ts'
import { signedAmount } from '../../lib/budgetGap.ts'
import { changeOrderReminderDue, changeOrderWaitedDays, crewWaitsFor, groupChangeOrders } from '../../lib/changeOrderGroups.ts'
import { changeOrderReminderMessage, remindedOnText } from '../../lib/clientReminders.ts'
import { monthDay, taipeiDay } from '../../lib/dateText.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { openedLabel, sendPhase } from '../../lib/linkOpens.ts'
import { shareUrl } from '../../lib/share.ts'
import { longWaitDays } from '../../lib/waitingSince.ts'
import ActionBar from '../ActionBar.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import CaseClientRequests from './CaseClientRequests.tsx'
import ChangeOrderRow from './ChangeOrderRow.tsx'
import ContractNow from './ContractNow.tsx'
import '../../styles/list-cards.css'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import { useLinkOpens } from '../../lib/useLinkOpens.ts'

function Waited({ days, text, none }: { days: number; text: string; none: string }) {
  return <span className={days >= longWaitDays ? 'text-warning' : undefined}>{days > 0 ? `${text} ${days} 天` : none}</span>
}

function YourTurnRow({ order, crewWaits, today }: { order: ChangeOrder; crewWaits: boolean; today: string }) {
  const days = changeOrderWaitedDays(order, today)
  const draft = order.status === 'draft'
  const facts = draft ? (
    <>
      <Waited days={days} text="草稿放了" none="今天開的草稿" />
      {crewWaits && <span className="text-danger">師傅停工等這張</span>}
    </>
  ) : (
    <span className="text-danger">業主{order.status === 'approved' ? '同意' : '退回'}了，還沒告訴師傅</span>
  )
  return (
    <ChangeOrderRow order={order} turn="yours" facts={facts}>
      <Link className="button button--secondary button--small" to={`/change-orders/${order.id}`} aria-label={`${draft ? '看過再傳' : '去告訴師傅'}：#${order.number} ${order.title}`}>
        {draft ? '看過再傳' : '去告訴師傅'}
      </Link>
    </ChangeOrderRow>
  )
}

type ClientTurnProps = { order: ChangeOrder; caseData: Case; link: LinkState | undefined; today: string; onReminded: () => void }

function ClientTurnRow({ order, caseData, link, today, onReminded }: ClientTurnProps) {
  const unsent = sendPhase(link) === 'unsent'
  const late = Boolean(order.replyBy) && order.replyBy < today
  const facts = (
    <>
      {unsent ? <span className="text-warning">還沒傳給業主</span> : <Waited days={changeOrderWaitedDays(order, today)} text="等了" none="今天傳出" />}
      {!unsent && <span>{openedLabel(link)}</span>}
      {order.replyBy && <span className={late ? 'text-danger' : undefined}>{late ? `回覆期限 ${monthDay(order.replyBy)} 已過` : `請業主 ${monthDay(order.replyBy)} 前回覆`}</span>}
      {order.lastRemindedAt && <span>{remindedOnText(order.lastRemindedAt, order.remindCount)}</span>}
    </>
  )
  const label = `#${order.number} ${order.title}`
  return (
    <ChangeOrderRow order={order} turn="client" facts={facts}>
      {unsent && !caseData.archivedAt && (
        <Link className="button button--secondary button--small" to={`/change-orders/${order.id}`} aria-label={`去傳給業主：${label}`}>
          去傳給業主
        </Link>
      )}
      {!unsent && order.shareToken && !caseData.archivedAt && (
        <LineShareLink
          token={order.shareToken}
          className={`button button--small ${changeOrderReminderDue(order, today) ? 'button--line' : 'button--secondary'}`}
          label={`LINE 提醒業主：${label}`}
          message={changeOrderReminderMessage(caseData, { label, total: order.total, extraDays: order.extraDays }, shareUrl(order.shareToken))}
          onShared={onReminded}
        >
          LINE 提醒業主
        </LineShareLink>
      )}
    </ChangeOrderRow>
  )
}

function OrderGroup({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) {
    return null
  }
  return (
    <section className="stack" aria-label={title}>
      <h2 className="change-title">
        {title} <span className="muted">{count} 張</span>
      </h2>
      <ul className="group">{children}</ul>
    </section>
  )
}

function OrderFold({ title, orders, total }: { title: string; orders: ChangeOrder[]; total?: number }) {
  if (orders.length === 0) {
    return null
  }
  return (
    <details className="fold-list">
      <summary>
        <h2 className="fold-list__title">{title}</h2>
        <span className="muted">
          {orders.length} 張{total !== undefined && `・${signedAmount(total)}`}
        </span>
      </summary>
      <ul className="group">
        {orders.map((order) => (
          <ChangeOrderRow
            key={order.id}
            order={order}
            facts={
              order.decidedAt && (
                <span>
                  {order.decidedBy} {monthDay(taipeiDay(order.decidedAt))} {order.status === 'approved' ? '同意' : `退回${order.rejectReason ? `：${order.rejectReason}` : ''}`}
                </span>
              )
            }
          />
        ))}
      </ul>
    </details>
  )
}

const sampleRows: SketchRow[] = [
  { name: '廚房多 3 個插座', detail: '業主已簽，可以施作', end: '+NT$ 6,600' },
  { name: '玄關鞋櫃不做', detail: '等業主簽', end: '−NT$ 22,000' },
]

function ChangeOrdersTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const [orders, setOrders] = useState<ChangeOrder[] | null>(null)
  const [error, setError] = useState('')
  const findOpen = useLinkOpens(caseData.id)
  const today = todayInTaipei()

  useEffect(() => {
    casePageApi
      .listChangeOrders(caseData.id)
      .then(setOrders)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  async function recordReminder(id: number) {
    try {
      const { lastRemindedAt, remindCount } = await api.recordChangeOrderReminder(id)
      setOrders((current) => current?.map((order) => (order.id === id ? { ...order, lastRemindedAt, remindCount } : order)) ?? null)
      setError('')
      onChanged?.()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const { yours, client, signed, returned, parked } = groupChangeOrders(orders ?? [], caseData.summary ?? {}, today)
  return (
    <section className="stack change-tab">
      <ErrorText message={error} />
      {caseData.summary && <ContractNow summary={caseData.summary} />}
      <CaseClientRequests caseId={caseData.id} clientName={caseData.clientName} orders={orders ?? []} onChanged={onChanged}>
        {orders?.length === 0 && <EmptySketch title="還沒有變更單" rows={sampleRows} />}
        <OrderGroup title="換你處理" count={yours.length}>
          {yours.map((order) => (
            <YourTurnRow key={order.id} order={order} crewWaits={crewWaitsFor(order, caseData.summary ?? {})} today={today} />
          ))}
        </OrderGroup>
        <OrderGroup title="等業主簽" count={client.length}>
          {client.map((order) => (
            <ClientTurnRow key={order.id} order={order} caseData={caseData} link={findOpen('change_order', order.id)} today={today} onReminded={() => void recordReminder(order.id)} />
          ))}
        </OrderGroup>
        <OrderFold title="業主已簽" orders={signed} total={signed.reduce((sum, { total }) => sum + total, 0)} />
        <OrderFold title="業主退回" orders={returned} />
        <OrderFold title="先不傳的草稿" orders={parked} />
      </CaseClientRequests>
      <ActionBar>
        <Link className="button button--primary" to={`/cases/${caseData.id}/change-orders/new`}>
          開變更單
        </Link>
      </ActionBar>
    </section>
  )
}

export default ChangeOrdersTab
