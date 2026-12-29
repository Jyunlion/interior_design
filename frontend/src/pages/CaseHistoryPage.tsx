import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { type CaseEvent, type CaseHistory, caseHistoryApi } from '../api/caseHistory.ts'
import AgreementSheet from '../components/history/AgreementSheet.tsx'
import HistoryPrint from '../components/history/HistoryPrint.tsx'
import HistoryRow from '../components/history/HistoryRow.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { byDay, chosenFilter, type HistoryFilter, historyFilters, historyLimits, inFilter, searchedEvents } from '../lib/caseHistory.ts'
import { fullDate } from '../lib/dateText.ts'
import { printWithPhotos } from '../lib/printWithPhotos.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/library-find.css'
import '../styles/chip-strip.css'
import '../styles/case-history.css'

const eventsAtOnce = 60
const title = '確認紀錄'

const weekday = new Intl.DateTimeFormat('zh-TW', { weekday: 'short', timeZone: 'UTC' })

type ListProps = { history: CaseHistory; caseId: number; query: string; filter: HistoryFilter; onQuery: (query: string) => void; onFilter: (filter: HistoryFilter) => void }

function HistoryList({ history, caseId, query, filter, onQuery, onFilter }: ListProps) {
  const [limit, setLimit] = useState(eventsAtOnce)
  const [opened, setOpened] = useState<CaseEvent | null>(null)
  const matched = searchedEvents(history.events, query)
  const shown = inFilter(matched, filter)
  const label = historyFilters.find(({ key }) => key === filter)?.label ?? ''
  return (
    <>
      <div className="library-find">
        <input className="input" type="search" aria-label="找紀錄" placeholder="找品項、單據、人或日期" autoComplete="off" value={query} onChange={(e) => onQuery(e.target.value)} />
      </div>
      <div className="chip-strip" role="group" aria-label="只看哪一種">
        {historyFilters.map((choice) => (
          <button key={choice.key} type="button" className={`chip-link${choice.key === filter ? ' chip-link--active' : ''}`} aria-pressed={choice.key === filter} onClick={() => onFilter(choice.key)}>
            {choice.label} <span className="history-count">{inFilter(matched, choice.key).length}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 && (
        <div className="empty stack">
          <p>{query.trim() ? `${filter === 'all' ? '所有紀錄' : `「${label}」`}裡沒有「${query.trim()}」。` : `還沒有「${label}」的紀錄。`}</p>
          {filter !== 'all' && matched.length > 0 && (
            <button type="button" className="button button--secondary" onClick={() => onFilter('all')}>
              看全部 {matched.length} 筆
            </button>
          )}
        </div>
      )}
      {byDay(shown.slice(0, limit)).map(({ day, events }) => (
        <section key={day} className="history-day" aria-label={fullDate(day)}>
          <h2 className="history-day__date">
            {fullDate(day)} <span className="muted">{weekday.format(new Date(day))}</span>
          </h2>
          <ul className="group">
            {events.map((event) => (
              <HistoryRow key={event.key} event={event} caseId={caseId} query={query} onOpen={setOpened} />
            ))}
          </ul>
        </section>
      ))}
      {shown.length > limit && (
        <button type="button" className="button button--secondary button--block" onClick={() => setLimit(limit + eventsAtOnce)}>
          再看 {Math.min(eventsAtOnce, shown.length - limit)} 筆，還有 {shown.length - limit} 筆
        </button>
      )}
      <details className="help-fold">
        <summary>哪些事查不到</summary>
        <ul className="hint history-limits">
          {historyLimits.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </details>
      {opened && <AgreementSheet event={opened} caseId={caseId} query={query} onClose={() => setOpened(null)} />}
    </>
  )
}

const sampleRows: SketchRow[] = [
  { name: '3/2 報價第 1 版', detail: '傳給業主' },
  { name: '3/3 報價第 1 版', detail: '業主打開看' },
  { name: '3/5 報價第 1 版', detail: '業主同意並簽名' },
]

function CaseHistoryPage() {
  const caseId = Number(useParams().caseId)
  const [params, setParams] = useSearchParams()
  const [printedAt, setPrintedAt] = useState(() => new Date().toISOString())
  const { value: history, phase, missing, error, reload } = useLoaded(`history-${caseId}`, () => caseHistoryApi.get(caseId))
  if (missing) {
    return <MissingCasePage title={title} />
  }
  const query = params.get('q') ?? ''
  const filter = chosenFilter(params.get('kind'), history?.events ?? [])
  const printed = inFilter(searchedEvents(history?.events ?? [], query), filter)
  const label = historyFilters.find(({ key }) => key === filter)?.label
  const narrowed = [filter !== 'all' && `「${label}」`, query.trim() && `找「${query.trim()}」的結果`].filter(Boolean).join('、')

  function change(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) {
          next.set(name, value)
        } else {
          next.delete(name)
        }
        return next
      },
      { replace: true },
    )
  }

  function print() {
    setPrintedAt(new Date().toISOString())
    void printWithPhotos()
  }

  return (
    <main className="page report-page history-page">
      <PageHeader
        title={title}
        backTo={`/cases/${caseId}`}
        actions={
          <button type="button" className="button button--secondary button--small" disabled={printed.length === 0} onClick={print}>
            列印 {printed.length} 筆
          </button>
        }
      />
      <div className="history-screen">
        {history && <p className="sheet-case">{history.caseName}</p>}
        {phase === 'loading' && <p className="muted">載入中…</p>}
        {phase === 'failed' && <LoadRetryNotice text={`紀錄讀不到：${error}`} onRetry={reload} />}
        {history && history.events.length === 0 && <EmptySketch title="還沒有紀錄" rows={sampleRows} />}
        {history && history.events.length > 0 && <HistoryList key={filter} history={history} caseId={caseId} query={query} filter={filter} onQuery={(text) => change('q', text)} onFilter={(kind) => change('kind', kind)} />}
      </div>
      {history && printed.length > 0 && <HistoryPrint history={history} events={printed} narrowed={narrowed} printedAt={printedAt} />}
    </main>
  )
}

export default CaseHistoryPage
