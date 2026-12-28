import type { CaseEvent, CaseHistory } from '../../api/caseHistory.ts'
import { followUpText, historyLimits, signatureSource } from '../../lib/caseHistory.ts'
import { formatDateTime, formatMoney } from '../../lib/format.ts'
import ReportStudioHeader from '../ReportStudioHeader.tsx'

type Props = { history: CaseHistory; events: CaseEvent[]; narrowed: string; printedAt: string }

function HistoryPrint({ history, events, narrowed, printedAt }: Props) {
  return (
    <article className="report history-print" aria-label="列印的確認紀錄">
      <header className="report__head">
        <ReportStudioHeader studio={history.studio} />
        <h1 className="report__title">{history.caseName}　確認紀錄</h1>
        <p>{[history.clientName && `業主 ${history.clientName}`, history.address].filter(Boolean).join('　')}</p>
        <p className="muted">
          台灣時間 {formatDateTime(printedAt)} 印出，共 {events.length} 筆，由舊到新{narrowed && `；只列${narrowed}`}
        </p>
      </header>
      <table className="report-table">
        <thead>
          <tr>
            <th>日期時間</th>
            <th>誰</th>
            <th>什麼事</th>
          </tr>
        </thead>
        <tbody>
          {events.toReversed().map((event) => {
            const signature = signatureSource(event)
            const lines = event.document?.kind === 'selections' ? (event.lines ?? []) : []
            return (
              <tr key={event.key}>
                <td className="date">{formatDateTime(event.at)}</td>
                <td>{event.who}</td>
                <td>
                  <strong>{event.what}</strong>
                  {event.amount !== undefined && <strong className="history-print__amount">{formatMoney(event.amount)}</strong>}
                  {[event.detail, followUpText(event), ...lines.map(({ text, amount }) => (amount === undefined ? text : `${text}（價差 ${formatMoney(amount)}）`)), event.later, event.unknown].filter(Boolean).map((text, index) => (
                    <span key={index} className="report-table__sub">
                      {text}
                    </span>
                  ))}
                  {signature && <img className="history-print__signature" src={signature} alt={`${event.who} 的簽名`} />}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <section className="history-print__limits">
        <strong>這份紀錄沒有的</strong>
        <ul>
          {historyLimits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </section>
    </article>
  )
}

export default HistoryPrint
