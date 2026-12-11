import type { CrewStatementEntry, CrewStatementShare } from '../../api/types.ts'
import { formatDate, formatMoney } from '../../lib/format.ts'
import { crewGreeting } from '../../lib/greeting.ts'
import Money from '../Money.tsx'

function entryTitle(entry: CrewStatementEntry): string {
  return [entry.trade, entry.note].filter(Boolean).join('・') || '款項'
}

function CrewStatementView({ statement }: { statement: CrewStatementShare['statement'] }) {
  return (
    <section className="stack">
      <p className="muted">{crewGreeting(statement.crewName, '師傅您好')}，以下是各案付給您的款項，付款後會自動更新。</p>
      <ul className="group" aria-label="合計">
        <li className="group__item">
          <div className="row">
            <span className="group__title">已付合計</span>
            <Money amount={statement.paidTotal} />
          </div>
          <div className="row">
            <span className={statement.unpaidTotal > 0 ? 'text-danger' : 'muted'}>未付合計</span>
            <Money amount={statement.unpaidTotal} className={statement.unpaidTotal > 0 ? 'text-danger' : undefined} />
          </div>
        </li>
      </ul>
      {statement.cases.length === 0 && <p className="empty">目前還沒有款項紀錄。</p>}
      {statement.cases.map((item, caseIndex) => (
        <section key={`${caseIndex}-${item.caseName}`} className="stack" aria-label={item.caseName}>
          <h2 className="section-title">
            {item.caseName}{' '}
            <span className="muted">
              已付 {formatMoney(item.paid)}
              {item.unpaid > 0 && `・未付 ${formatMoney(item.unpaid)}`}
            </span>
          </h2>
          <ul className="group">
            {item.entries.map((entry, index) => (
              <li key={index} className="group__item">
                <div className="row">
                  <span className="group__main">
                    <span className="group__title">{entryTitle(entry)}</span>
                    <span className="muted">{formatDate(entry.spentOn)}</span>
                  </span>
                  <Money amount={entry.amount} />
                </div>
                <p>
                  {entry.paid ? (
                    <span className="badge badge--confirmed">{entry.paidOn ? `已付・${formatDate(entry.paidOn)}` : '已付'}</span>
                  ) : (
                    <span className="badge badge--warning">未付</span>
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
