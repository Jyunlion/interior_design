import { useState } from 'react'
import { Link } from 'react-router'
import type { Receivable, StopNotice, Studio } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { type CollectRow, foldCollectRows, reportedAmount } from '../../lib/moneyDue.ts'
import { overdueNudgeMessage, remindedText } from '../../lib/payments.ts'
import { formatDayRange } from '../../lib/schedule.ts'
import { noticeStatus, preBreakBillingTotal } from '../../lib/stopNotices.ts'
import type { Loaded } from '../../lib/useLoaded.ts'
import { type StudioGate, useStudioGate } from '../../lib/useStudioGate.ts'
import CombinedPaymentRequest from '../CombinedPaymentRequest.tsx'
import LineShareLink from '../LineShareLink.tsx'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'
import StudioGateNotice from '../StudioGateNotice.tsx'

type Row<Kind extends CollectRow['kind']> = Extract<CollectRow, { kind: Kind }>

type RowLinkProps = { row: CollectRow; what: string; detail: string; late?: boolean }

function RowLink({ row, what, detail, late = false }: RowLinkProps) {
  return (
    <Link className="group__link" to={row.to}>
      <span className="group__main">
        <span className="group__title">{row.caseName}</span>
        <span className="muted">
          <strong className={late ? 'text-danger' : 'money-act__what'}>{what}</strong>
          {detail && `・${detail}`}
        </span>
      </span>
      <Money amount={row.amount} />
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </Link>
  )
}

function namesOf(items: { name: string }[]): string {
  return items.length === 1 ? items[0].name : `${items.length} 期`
}

function partPaidText({ paidAmount = 0, amount }: Pick<Receivable, 'paidAmount' | 'amount'>): string {
  return paidAmount > 0 ? `已收 ${formatMoney(paidAmount)}，尚差 ${formatMoney(amount)}` : ''
}

type OverdueProps = { row: Row<'overdue'>; firstId: number; studio: Loaded<Studio>; onReminded: (id: number) => void }

function OverdueRow({ row, firstId, studio, onReminded }: OverdueProps) {
  const { items } = row
  const single = items.length === 1
  return (
    <li>
      <RowLink row={row} what={`逾期 ${items[0].daysOverdue ?? 0} 天`} detail={namesOf(items)} late />
      {items.map((item) => (
        <div key={item.milestoneId} className="money-act__nudge">
          <span className="muted">{[single ? '' : `${item.name} ${formatMoney(item.amount)}`, partPaidText(item), remindedText(item)].filter(Boolean).join('・')}</span>
          <LineShareLink
            className={`button ${item.milestoneId === firstId ? 'button--line' : 'button--secondary'} button--small`}
            label={`${(item.remindCount ?? 0) > 0 ? '再傳催款訊息' : '傳催款訊息'}：${row.caseName} ${item.name}`}
            message={overdueNudgeMessage(item, studio.value)}
            needs={[studio]}
            onShared={() => onReminded(item.milestoneId)}
          >
            {(item.remindCount ?? 0) > 0 ? '再傳催款訊息' : '傳催款訊息'}
          </LineShareLink>
        </div>
      ))}
    </li>
  )
}

function ReportedRow({ row }: { row: Row<'reported'> }) {
  const late = Math.max(...row.items.map((item) => item.daysOverdue ?? 0))
  const short = row.items.length === 1 && reportedAmount(row.items[0]) < row.items[0].amount ? `這期共 ${formatMoney(row.items[0].amount)}` : ''
  return (
    <li>
      <RowLink row={row} what="核對匯款" detail={[namesOf(row.items), short, late > 0 ? `逾期 ${late} 天` : ''].filter(Boolean).join('・')} />
    </li>
  )
}

function BillableRow({ row, gate, onChanged }: { row: Row<'billable'>; gate: StudioGate; onChanged: () => void }) {
  const [requestedIds, setRequestedIds] = useState<number[]>([])
  const [sending, setSending] = useState(false)
  const pending = row.items.filter(({ milestoneId }) => !requestedIds.includes(milestoneId))
  return (
    <li>
      <RowLink row={row} what={pending.length === 0 ? '已請款' : '可以請款'} detail={namesOf(row.items)} />
      {(pending.length >= 2 || sending) && (
        <div className="money-act__form">
          <CombinedPaymentRequest
            caseName={row.caseName}
            clientName={row.items[0].clientName}
            items={pending.map(({ milestoneId, name, amount }) => ({ milestoneId, name, amount }))}
            gate={gate}
            onRequested={(milestones) => {
              setRequestedIds((current) => [...current, ...milestones.map(({ id }) => id)])
              setSending(true)
            }}
            onDone={() => {
              setSending(false)
              onChanged()
            }}
          />
        </div>
      )}
    </li>
  )
}

function PreBreakRow({ notice, today }: { notice: StopNotice; today: string }) {
  const readyNow = notice.billing.filter((b) => b.readyNow)
  return (
    <li>
      <Link className="group__link" to="/studio/stop-notices">
        <span className="group__main">
          <span className="group__title">停工前可以請的款</span>
          <span className="muted">
            {notice.title} {formatDayRange(notice.startsOn, notice.endsOn)}，{noticeStatus(notice, today).text}
          </span>
          {readyNow.length > 0 && <span className="muted">現在就可以請 {formatMoney(preBreakBillingTotal(readyNow))}</span>}
        </span>
        <Money amount={preBreakBillingTotal(notice.billing)} />
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
    </li>
  )
}

type Props = { rows: CollectRow[]; notices: StopNotice[]; today: string; studio: Loaded<Studio>; onReminded: (id: number) => void; onChanged: () => void }

function MoneyToCollect({ rows, notices, today, studio, onReminded, onChanged }: Props) {
  const [allShown, setAllShown] = useState(false)
  const gate = useStudioGate('payment')
  const { first, hidden } = foldCollectRows(rows)
  const firstOverdue = rows.find((row) => row.kind === 'overdue')?.items[0].milestoneId ?? 0

  return (
    <section className="stack" aria-label="該收的錢">
      <h2 className="section-title">該收的錢</h2>
      <ul className="group money-act">
        {(allShown ? rows : first).map((row) => {
          const key = `${row.kind}-${row.caseId}`
          switch (row.kind) {
            case 'overdue':
              return <OverdueRow key={key} row={row} firstId={firstOverdue} studio={studio} onReminded={onReminded} />
            case 'reported':
              return <ReportedRow key={key} row={row} />
            case 'billable':
              return <BillableRow key={key} row={row} gate={gate} onChanged={onChanged} />
            case 'advance':
              return (
                <li key={key}>
                  <RowLink row={row} what="代墊款還沒請" detail={`${row.count} 筆`} />
                </li>
              )
          }
        })}
        <MoreRows hidden={hidden} open={allShown} onToggle={() => setAllShown(!allShown)} />
        {notices.map((notice) => (
          <PreBreakRow key={notice.id} notice={notice} today={today} />
        ))}
      </ul>
      <StudioGateNotice gate={gate} />
    </section>
  )
}

export default MoneyToCollect
