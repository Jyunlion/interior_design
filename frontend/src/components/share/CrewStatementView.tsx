import type { ReactNode } from 'react'
import type { CrewStatementClaim, CrewStatementEntry, CrewStatementShare } from '../../api/types.ts'
import { crewClaimsTotal, statementClaimStatus } from '../../lib/crewClaims.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatDate, unbrokenMoney } from '../../lib/format.ts'
import { crewGreeting } from '../../lib/greeting.ts'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'

function entryTitle(entry: CrewStatementEntry): string {
  return [entry.trade, entry.note].filter(Boolean).join('・') || '款項'
}

function OpenClaims({ claims }: { claims: CrewStatementClaim[] }) {
  if (claims.length === 0) {
    return null
  }
  const pending = claims.filter((claim) => claim.status === 'pending').length
  return (
    <section className="stack" aria-label="您送出的請款">
      <h2 className="section-title">
        您送出的請款 {pending > 0 && <span className="muted">{pending} 筆核對中</span>}
      </h2>
      <p className="hint">退回的請看原因，在進場連結按「修改後重送」。</p>
      <ul className="group">
        {claims.map((claim, index) => {
          const status = statementClaimStatus(claim)
          return (
            <li key={index} className="group__item">
              <div className="row">
                <span className="group__main">
                  <span className="group__title">{claim.caseName}</span>
                  <span className="muted">請款 {monthDay(claim.claimedOn)}</span>
                </span>
                <Money amount={claim.amount} />
              </div>
              <span className="pre-wrap">{claim.description}</span>
              <p>
                <StatusBadge status={status.badge} label={status.label} />
              </p>
              {claim.status === 'returned' && claim.resubmitted && (
                <p className="muted pre-wrap">原本退回：{claim.returnReason}。您已修改後重送，見上方待核對。</p>
              )}
              {claim.status === 'returned' && !claim.resubmitted && claim.returnReason && (
                <p className="notice notice--warning pre-wrap">退回原因：{claim.returnReason}</p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function CrewStatementView({ statement, children }: { statement: CrewStatementShare['statement']; children?: ReactNode }) {
  const pending = statement.claims.filter((claim) => claim.status === 'pending')
  return (
    <section className="stack">
      <p className="muted">{crewGreeting(statement.crewName, '師傅您好')}，以下是各案付給您的款項。</p>
      <dl className={`statement-totals${pending.length > 0 ? ' statement-totals--waiting' : ''}`} aria-label="合計">
        {pending.length > 0 && (
          <div className="statement-totals__pending">
            <dt>等設計師核對 {pending.length} 筆</dt>
            <dd>
              <Money amount={crewClaimsTotal(pending)} />
            </dd>
          </div>
        )}
        <div className="statement-totals__unpaid">
          <dt className={statement.unpaidTotal > 0 ? 'text-danger' : 'muted'}>未付合計{pending.length > 0 && <span className="statement-totals__note">不含核對中的</span>}</dt>
          <dd>
            <Money amount={statement.unpaidTotal} className={statement.unpaidTotal > 0 ? 'text-danger' : undefined} />
          </dd>
        </div>
        <div>
          <dt>已付合計</dt>
          <dd>
            <Money amount={statement.paidTotal} />
          </dd>
        </div>
      </dl>
      {children}
      <OpenClaims claims={statement.claims} />
      {statement.cases.length === 0 && <p className="empty">目前還沒有款項紀錄。</p>}
      {statement.cases.map((item, caseIndex) => (
        <section key={`${caseIndex}-${item.caseName}`} className="stack" aria-label={item.caseName}>
          <h2 className="section-title">
            {item.caseName}{' '}
            <span className="muted">
              已付 {unbrokenMoney(item.paid)}
              {item.unpaid > 0 && `・未付 ${unbrokenMoney(item.unpaid)}`}
            </span>
          </h2>
          <ul className="group">
            {item.entries.map((entry, index) => (
              <li key={index} className="group__item">
                <div className="row">
                  <span className="group__main">
                    <span className="group__title">{entryTitle(entry)}</span>
                    <span className="muted">
                      記帳 {formatDate(entry.spentOn)}
                      {entry.claimedOn && `・您的請款 ${monthDay(entry.claimedOn)}`}
                    </span>
                  </span>
                  <Money amount={entry.amount} />
                </div>
                <p>
                  {entry.paid ? (
                    <span className="badge badge--confirmed">{entry.paidOn ? `已付・${formatDate(entry.paidOn)}` : '已付'}</span>
                  ) : (
                    <>
                      <span className="badge badge--warning">未付</span>
                      {entry.dueOn && <span className="muted"> 預計 {monthDay(entry.dueOn)} 匯款</span>}
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  )
}

export default CrewStatementView
