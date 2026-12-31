import { useState } from 'react'
import { Link } from 'react-router'
import type { StopNotice } from '../../api/types.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { formatMoney } from '../../lib/format.ts'
import { type OwedGroup, sumOf, type UnaskedRow, unreportedDue } from '../../lib/moneyDue.ts'
import { preBreakBillingTotal } from '../../lib/stopNotices.ts'
import { type StudioGate, useStudioGate } from '../../lib/useStudioGate.ts'
import CombinedPaymentRequest from '../CombinedPaymentRequest.tsx'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'
import StudioGateNotice from '../StudioGateNotice.tsx'
import OwedMoney from './OwedMoney.tsx'
import type { OwedRowProps } from './OwedRow.tsx'
import { formatDayRange } from '../../lib/dateText.ts'
import { noticeStatus } from '../../lib/stopNoticeStatus.ts'

type RowLinkProps = { row: UnaskedRow; what: string; detail: string }

function RowLink({ row, what, detail }: RowLinkProps) {
  return (
    <Link className="group__link" to={row.to}>
      <span className="group__main">
        <span className="group__title">{row.caseName}</span>
        <span className="muted">
          <strong className="money-act__what">{what}</strong>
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

function BillableRow({ row, owedBefore, gate, onChanged }: { row: Extract<UnaskedRow, { kind: 'billable' }>; owedBefore: number; gate: StudioGate; onChanged: () => void }) {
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
            owedBefore={owedBefore}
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

const unaskedShown = 3

type Props = { groups: OwedGroup[]; rows: UnaskedRow[]; notices: StopNotice[]; onChanged: () => void } & Omit<OwedRowProps, 'onAlreadySent' | 'receivable' | 'remindTogether' | 'dueTogether' | 'sendsFirst'>

function MoneyToCollect({ groups, rows, notices, onChanged, ...owed }: Props) {
  const [allShown, setAllShown] = useState(false)
  const gate = useStudioGate('payment')
  const { first, hidden } = foldRows(rows, unaskedShown)

  return (
    <section className="stack" aria-label="該收的錢">
      {groups.length > 0 ? <OwedMoney groups={groups} onAlreadySent={onChanged} {...owed} /> : <p className="empty">沒有請了款還沒收到的錢。</p>}
      {(rows.length > 0 || notices.length > 0) && (
        <div id="billable" className="stack owed-group" role="group" aria-label="可以請款">
          <h3 className="section-title">
            <span>
              可以請款 <span className="muted">還沒跟業主請</span>
            </span>
            {rows.length > 0 && <Money amount={sumOf(rows)} />}
          </h3>
          <ul className="group">
            {(allShown ? rows : first).map((row) =>
              row.kind === 'billable' ? (
                <BillableRow key={`billable-${row.caseId}`} row={row} owedBefore={unreportedDue(groups.flatMap(({ items }) => items), row.caseId)} gate={gate} onChanged={onChanged} />
              ) : (
                <li key={`advance-${row.caseId}`}>
                  <RowLink row={row} what="代墊款還沒請" detail={`${row.count} 筆`} />
                </li>
              ),
            )}
            <MoreRows hidden={hidden} open={allShown} onToggle={() => setAllShown(!allShown)} />
            {notices.map((notice) => (
              <PreBreakRow key={notice.id} notice={notice} today={owed.today} />
            ))}
          </ul>
          <StudioGateNotice gate={gate} />
        </div>
      )}
    </section>
  )
}

export default MoneyToCollect
