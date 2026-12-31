import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../../api/client.ts'
import type { Case, ChangeOrder, CrewIssue, LinkState } from '../../api/types.ts'
import { signedAmount } from '../../lib/budgetGap.ts'
import { changeOrderReminderDue, changeOrderWaitedDays, crewWaitsFor, groupChangeOrders, waitsForShift } from '../../lib/changeOrderGroups.ts'
import { changeOrderReminderMessage, remindedOnText } from '../../lib/clientReminders.ts'
import { revisedByText } from '../../lib/changeRevisions.ts'
import { extraAskText, extraPending } from '../../lib/crewExtras.ts'
import { monthDay, taipeiDay } from '../../lib/dateText.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { openedLabel, sendPhase } from '../../lib/linkOpens.ts'
import { shareUrl } from '../../lib/share.ts'
import { longWaitDays } from '../../lib/waitingSince.ts'
import ActionBar from '../ActionBar.tsx'
import SeenBy from '../SeenBy.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import CaseClientRequests from './CaseClientRequests.tsx'
import ChangeOrderRow from './ChangeOrderRow.tsx'
import ContractNow from './ContractNow.tsx'
import '../../styles/list-cards.css'
import { casePageApi } from '../../api/casePage.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { visitsApi } from '../../api/visits.ts'
import { errorMessage } from '../../api/request.ts'
import { useLinkOpens } from '../../lib/useLinkOpens.ts'

function Waited({ days, text, none }: { days: number; text: string; none: string }) {
  return <span className={days >= longWaitDays ? 'text-warning' : undefined}>{days > 0 ? `${text} ${days} 天` : none}</span>
}

function YourTurnRow({ order, crewWaits, toShift, today }: { order: ChangeOrder; crewWaits: boolean; toShift: boolean; today: string }) {
  const days = changeOrderWaitedDays(order, today)
  const draft = order.status === 'draft'
  const action = draft ? '看過再傳' : crewWaits ? '去告訴師傅' : '去順延'
  const facts = draft ? (
    <>
      <Waited days={days} text="草稿放了" none="今天開的草稿" />
      {order.revises && <span>改自業主退回的 #{order.revises.number}</span>}
      {crewWaits && <span className="text-danger">師傅停工等這張</span>}
    </>
  ) : (
    <>
      {crewWaits && <span className="text-danger">業主{order.status === 'approved' ? '同意' : '退回'}了，還沒告訴師傅</span>}
      {toShift && <span className="text-warning">業主同意加 {order.extraDays} 天，排程還沒順延</span>}
    </>
  )
  return (
    <ChangeOrderRow order={order} turn="yours" facts={facts}>
      <Link className="button button--secondary button--small" to={`/change-orders/${order.id}`} aria-label={`${action}：#${order.number} ${order.title}`}>
        {action}
      </Link>
    </ChangeOrderRow>
  )
}

type CrewExtraRowProps = { issue: CrewIssue; busy: boolean; onOpen: () => void; onDecline: () => void }

function CrewExtraRow({ issue, busy, onOpen, onDecline }: CrewExtraRowProps) {
  const [photoId] = issue.photoIds
  const what = `${issue.trade.trim()} ${issue.description}`
  return (
    <li className="change-row change-row--yours">
      {photoId && (
        <span className="change-row__photo">
          <img src={thumbUrl(photoUrl(photoId))} alt="" loading="lazy" />
        </span>
      )}
      <div className="change-row__main">
        <div className="change-row__head">
          <strong>{extraAskText(issue)}</strong>
          <SeenBy who="me" />
        </div>
        <p className="pre-wrap">{what}</p>
        <div className="change-row__foot">
          <button type="button" className="button button--quiet button--small" disabled={busy} aria-label={`不用開：${what}`} onClick={onDecline}>
            不用開
          </button>
          <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`開變更單：${what}`} onClick={onOpen}>
            開變更單
          </button>
        </div>
      </div>
    </li>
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

function OrderGroup({ title, count, unit = '張', children }: { title: string; count: number; unit?: string; children: ReactNode }) {
  if (count === 0) {
    return null
  }
  return (
    <section className="stack" aria-label={title}>
      <h2 className="change-title">
        {title} <span className="muted">{count} {unit}</span>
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
                <>
                  <span>
                    {order.decidedBy} {monthDay(taipeiDay(order.decidedAt))} {order.status === 'approved' ? '同意' : `退回${order.rejectReason ? `：${order.rejectReason}` : ''}`}
                  </span>
                  {order.revisedBy && <span>{revisedByText(order.revisedBy)}</span>}
                </>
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
  const [extras, setExtras] = useState<CrewIssue[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const findOpen = useLinkOpens(caseData.id)
  const today = todayInTaipei()

  useEffect(() => {
    casePageApi
      .listChangeOrders(caseData.id)
      .then(setOrders)
      .catch((failure) => setError(errorMessage(failure)))
    casePageApi
      .listCrewIssues(caseData.id)
      .then((listed) => setExtras(listed.filter(extraPending)))
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  async function decideExtra(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const openOrderFor = (issue: CrewIssue) =>
    decideExtra(async () => {
      const { changeOrderId } = await visitsApi.convertCrewIssueToChangeOrder(issue.id)
      await navigate(`/change-orders/${changeOrderId}`)
    })

  const declineExtra = (issue: CrewIssue) =>
    decideExtra(async () => {
      await visitsApi.declineCrewIssueExtra(issue.id)
      setExtras((current) => current.filter(({ id }) => id !== issue.id))
    })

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

  const toDecide = caseData.archivedAt ? [] : extras
  const { yours, client, signed, returned, parked } = groupChangeOrders(orders ?? [], caseData.summary ?? {}, today)
  return (
    <section className="stack change-tab">
      <ErrorText message={error} />
      {caseData.summary && <ContractNow summary={caseData.summary} />}
      <CaseClientRequests caseId={caseData.id} clientName={caseData.clientName} orders={orders ?? []} onChanged={onChanged}>
        {orders?.length === 0 && toDecide.length === 0 && <EmptySketch title="還沒有變更單" rows={sampleRows} />}
        <OrderGroup title="換你處理" count={toDecide.length + yours.length} unit={toDecide.length > 0 ? '件' : '張'}>
          {toDecide.map((issue) => (
            <CrewExtraRow key={`crew-${issue.id}`} issue={issue} busy={busy} onOpen={() => void openOrderFor(issue)} onDecline={() => void declineExtra(issue)} />
          ))}
          {yours.map((order) => (
            <YourTurnRow key={order.id} order={order} crewWaits={crewWaitsFor(order, caseData.summary ?? {})} toShift={waitsForShift(order, caseData.summary ?? {})} today={today} />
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
