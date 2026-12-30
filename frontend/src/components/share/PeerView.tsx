import type { ReactNode } from 'react'
import type { LineItemView, PaymentMilestone, PeerCase } from '../../api/types.ts'
import { costExpenses, expectedMargin, finishedMargin, quotedMarginName, unfinishedMarginLabel, withPercent } from '../../lib/expenses.ts'
import { draftMargin, toDraftItems } from '../../lib/items.ts'
import { latestDocuments } from '../../lib/peer.ts'
import { planRange } from '../../lib/plannedDates.ts'
import ItemsTable from '../ItemsTable.tsx'
import Money from '../Money.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import StatusBadge from '../StatusBadge.tsx'
import CrewIcon, { type CrewShape } from './CrewIcon.tsx'
import DocumentList from './DocumentList.tsx'
import PeerMoneyTape from './PeerMoneyTape.tsx'
import { sharePhotoUrl } from '../../api/shareUrls.ts'

type Props = { token: string; peer: PeerCase }

function Section({ title, count, icon, children }: { title: string; count: number; icon: CrewShape; children: ReactNode }) {
  if (count === 0) {
    return null
  }
  return (
    <details className="peer-section">
      <summary className="peer-section__summary">
        <CrewIcon shape={icon} />
        {title}（{count}）
      </summary>
      {children}
    </details>
  )
}

function Photos({ token, ids, alt }: { token: string; ids: number[]; alt: string }) {
  return <PhotoLinks ids={ids} srcFor={(id) => sharePhotoUrl(token, id)} alt={alt} />
}

function CostLine({ name, items, deducted = 0 }: { name: string; items: LineItemView[]; deducted?: number }) {
  const { revenue, cost, missingCost } = draftMargin(toDraftItems(items), deducted)
  const margin = expectedMargin(revenue, cost, missingCost > 0)
  if (!margin) {
    return <p className="muted">報價沒填成本</p>
  }
  return (
    <p className="muted">
      報價成本 <Money amount={cost} />・{name} {margin.atMost && '最多 '}
      <Money amount={margin.amount} />
      {missingCost > 0 && `（${missingCost} 項沒填成本）`}
    </p>
  )
}

function MilestoneList({ milestones }: { milestones: PaymentMilestone[] }) {
  return (
    <ul className="group">
      {milestones.map((milestone) => (
        <li key={milestone.id} className="group__item">
          <div className="row">
            <strong>{milestone.name}</strong>
            <Money amount={milestone.amount} />
          </div>
          <div className="row">
            <StatusBadge status={milestone.status} />
            {milestone.paidAmount > 0 && (
              <span className="muted">
                已收 <Money amount={milestone.paidAmount} />
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

function PeerView({ token, peer }: Props) {
  const c = peer.case
  const expenseTotal = costExpenses(peer.expenses).reduce((sum, expense) => sum + expense.amount, 0)
  const { complete, margin } = finishedMargin(c.summary.contractTotal - (c.summary.contractTax ?? 0), { expenseTotal, finishedCost: peer.finishedMargin?.cost, atMost: peer.finishedMargin?.costsIncomplete })
  const plan = planRange(c.startOn, c.finishOn)
  const documents = latestDocuments(peer.documents)
  return (
    <section className="stack peer-view">
      <p className="notice notice--warning">唯讀檢視：這是設計師分享給同業的案件資料，無法修改。內容含報價成本與收支，請勿轉傳給業主。</p>
      <dl className="peer-facts">
        {c.clientName && (
          <>
            <dt>業主</dt>
            <dd>
              {c.clientName}
              {c.clientPhone && `・${c.clientPhone}`}
            </dd>
          </>
        )}
        {c.areaPing > 0 && (
          <>
            <dt>坪數</dt>
            <dd>{c.areaPing} 坪</dd>
          </>
        )}
        {plan && (
          <>
            <dt>工期</dt>
            <dd>{plan}</dd>
          </>
        )}
      </dl>
      {c.notes && <p className="pre-wrap">{c.notes}</p>}
      {c.siteRules && <p className="pre-wrap muted">工地規範：{c.siteRules}</p>}
      <PeerMoneyTape contract={c.summary.contractTotal} received={c.summary.paidTotal} spent={expenseTotal}>
        {(c.acceptedAt || c.archivedAt) && (
          <div className="peer-tape__margin">
            <dt>{complete ? withPercent('實際毛利', margin) : unfinishedMarginLabel}</dt>
            <dd>
              {!complete && '約 '}
              <Money amount={margin.amount} />
            </dd>
          </div>
        )}
      </PeerMoneyTape>
      <Section icon="order" title="報價單" count={peer.quotes.length}>
        {peer.quotes.map((quote) => (
          <div key={quote.id} className="stack peer-doc">
            <div className="row">
              <strong>第 {quote.version} 版</strong>
              <StatusBadge status={quote.status} />
            </div>
            <ItemsTable items={quote.items} total={quote.total} discount={quote.discount} designCredit={quote.designCredit} tax={quote.tax} />
            <CostLine name={quotedMarginName} items={quote.items} deducted={quote.discount + (quote.designCredit ?? 0)} />
          </div>
        ))}
      </Section>
      <Section icon="change" title="變更單" count={peer.changeOrders.length}>
        {peer.changeOrders.map((order) => (
          <div key={order.id} className="stack peer-doc">
            <div className="row">
              <strong>
                #{order.number} {order.title}
              </strong>
              <StatusBadge status={order.status} />
            </div>
            {order.reason && <p className="muted pre-wrap">{order.reason}</p>}
            <ItemsTable items={order.items} total={order.total} tax={order.tax} change />
            <CostLine name="變更單毛利" items={order.items} />
            <Photos token={token} ids={order.photoIds} alt={`變更單 #${order.number} 照片`} />
          </div>
        ))}
      </Section>
      <Section icon="claims" title="工程請款" count={peer.payments.length}>
        <MilestoneList milestones={peer.payments} />
      </Section>
      <Section icon="designFee" title="設計費" count={peer.designFees.length}>
        <MilestoneList milestones={peer.designFees} />
      </Section>
      <Section icon="receipt" title="支出" count={peer.expenses.length}>
        <ul className="group">
          {peer.expenses.map((expense) => (
            <li key={expense.id} className="group__item">
              <div className="row">
                <strong>{expense.payee}</strong>
                <Money amount={expense.amount} />
              </div>
              <span className="muted">
                {expense.spentOn}
                {expense.trade && `・${expense.trade}`}
                {expense.paid ? '・已付' : '・未付'}
              </span>
              {expense.note && <p className="muted pre-wrap">{expense.note}</p>}
              <Photos token={token} ids={expense.photoIds} alt={`${expense.payee} 收據`} />
            </li>
          ))}
        </ul>
      </Section>
      <Section icon="schedule" title="工班排程" count={peer.schedule.length}>
        <ul className="group">
          {peer.schedule.map((assignment) => (
            <li key={assignment.id} className="group__item">
              <div className="row">
                <strong>{assignment.trade}</strong>
                <span className="muted">
                  {assignment.startsOn}～{assignment.endsOn}
                </span>
              </div>
              <span className="muted">
                {assignment.crewName}
                {assignment.doneAt && '・已完工'}
              </span>
              {assignment.note && <p className="muted pre-wrap">{assignment.note}</p>}
            </li>
          ))}
        </ul>
      </Section>
      <Section icon="photos" title="施工日誌" count={peer.siteLogs.length}>
        <ul className="group">
          {peer.siteLogs.map((log) => (
            <li key={log.id} className="group__item">
              <strong>{log.logDate}</strong>
              <p className="pre-wrap">{log.summary}</p>
              <Photos token={token} ids={log.photoIds} alt={`${log.logDate} 施工照片`} />
            </li>
          ))}
        </ul>
      </Section>
      <Section icon="selections" title="選材" count={peer.selections.length}>
        <ul className="group">
          {peer.selections.map((selection) => (
            <li key={selection.id} className="group__item">
              <div className="row">
                <strong>
                  {selection.location} {selection.item}
                </strong>
                <StatusBadge status={selection.status} />
              </div>
              {selection.spec && <span className="muted">{selection.spec}</span>}
              <Photos token={token} ids={selection.photoIds} alt={`${selection.item} 選材照片`} />
            </li>
          ))}
        </ul>
      </Section>
      <Section icon="punch" title="驗收缺失" count={peer.punchItems.length}>
        <ul className="group">
          {peer.punchItems.map((punch) => (
            <li key={punch.id} className="group__item">
              <div className="row">
                <strong>
                  {punch.location} {punch.description}
                </strong>
                <StatusBadge status={punch.status} label={punch.status === 'fixed' ? '已改善' : '待改善'} />
              </div>
              {punch.trade && <span className="muted">{punch.trade}</span>}
              <Photos token={token} ids={punch.photoIds} alt={`${punch.location} 缺失照片`} />
            </li>
          ))}
        </ul>
      </Section>
      <Section icon="meeting" title="會議紀錄" count={peer.meetings.length}>
        <ul className="group">
          {peer.meetings.map((meeting) => (
            <li key={meeting.id} className="group__item">
              <div className="row">
                <strong>{meeting.title}</strong>
                <span className="muted">{meeting.heldOn}</span>
              </div>
              <p className="pre-wrap">{meeting.body}</p>
            </li>
          ))}
        </ul>
      </Section>
      {documents.length > 0 && <DocumentList token={token} documents={documents} thumbs revisions="note" />}
    </section>
  )
}

export default PeerView
