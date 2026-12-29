import { Link, useParams } from 'react-router'
import { caseLookbackApi, type CaseLookback } from '../api/caseLookback.ts'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import LearnCosts from '../components/lookback/LearnCosts.tsx'
import TradeRow from '../components/lookback/TradeRow.tsx'
import WhoPaid from '../components/lookback/WhoPaid.tsx'
import { canCompare, gapParts, gapResult, lookbackGaps, lookbackStory, teachingTrades, tradeBar } from '../lib/caseLookback.ts'
import { lookbackName } from '../lib/caseLookbackPath.ts'
import { unbrokenMoney } from '../lib/format.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/case-lookback.css'
import { caseMarginPath } from '../lib/casePlaces.ts'

function Trades({ lookback }: { lookback: CaseLookback }) {
  const compared = lookback.trades.filter(canCompare)
  const uncosted = lookback.trades.filter((trade) => !canCompare(trade))
  const { quotedCost, spent, gap, reading } = lookback
  const comparable = reading === '' && lookback.missingCost === 0
  const parts = comparable ? gapParts(lookback) : []
  return (
    <>
      {compared.length > 0 && (
        <section className="stack" aria-label="各工種報的和花的">
          <div className="cut-legend">
            <h2>{reading === '' ? '哪個工種報少了' : '目前記到的'}</h2>
            <p className="muted">線＝報的成本，斜紋＝超過的。條越粗，報的錢越多。</p>
          </div>
          <ul className="lookback-trades">
            {compared.map((trade) => (
              <TradeRow key={trade.trade} trade={trade} bar={tradeBar(trade, compared)} readable={reading === ''} />
            ))}
            <li className="lookback-total">
              <strong>合計</strong>
              <dl className="lookback-total__parts">
                <div>
                  <dt>報的（含變更單）</dt>
                  <dd>{unbrokenMoney(quotedCost)}</dd>
                </div>
                <div>
                  <dt>花的</dt>
                  <dd>{unbrokenMoney(spent)}</dd>
                </div>
              </dl>
              {uncosted.length > 0 && <span className="muted">花的包含 {unbrokenMoney(uncosted.reduce((sum, trade) => sum + trade.spent, 0))} 是沒填成本的工種</span>}
              {parts.length > 0 && (
                <dl className="lookback-total__parts">
                  {parts.map(({ label, amount }) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        {amount > 0 ? '＋' : '－'}
                        {unbrokenMoney(Math.abs(amount))}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {comparable && (gap !== 0 || parts.length > 0) && <strong>{gapResult(lookback)}</strong>}
            </li>
          </ul>
        </section>
      )}
      {uncosted.length > 0 && (
        <section className="stack" aria-label="沒填成本的工種">
          <h2>報價沒填成本，比不出來</h2>
          <ul className="lookback-trades">
            {uncosted.map((trade) => (
              <TradeRow key={trade.trade} trade={trade} readable={reading === ''} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function Lookback({ caseId, lookback, onChanged }: { caseId: number; lookback: CaseLookback; onChanged: (lookback: CaseLookback) => void }) {
  const { clauses, note } = lookbackStory(lookback)
  const gaps = lookbackGaps(lookback)
  const teaching = teachingTrades(lookback)
  const { reading, kept = 0 } = lookback
  const expensesPath = `/cases/${caseId}?tab=expenses`
  return (
    <>
      <div className="desk__side lookback-side">
        <header className="lookback-story">
          <p className="muted">{lookback.caseName}</p>
          <h2>
            {clauses.map((clause, index) => (
              <span key={clause}>
                {clause}
                {index < clauses.length - 1 ? '，' : '。'}
              </span>
            ))}
          </h2>
          {note && <p className="muted">{note}</p>}
          {(reading === 'nothing' || reading === 'few') && (
            <Link className="button button--primary button--block" to={expensesPath}>
              去補支出
            </Link>
          )}
        </header>
        {reading === '' && <WhoPaid lookback={lookback} />}
        {gaps.length > 0 && (
          <section className="lookback-gaps" aria-label="還缺的資料">
            <h2>還缺這些，數字會再變</h2>
            <ul>
              {gaps.map((gap) => (
                <li key={gap}>{gap}</li>
              ))}
            </ul>
            {reading === '' && <Link to={expensesPath}>看支出 ›</Link>}
          </section>
        )}
      </div>
      <div className="desk__main lookback-main">
        {reading !== 'nothing' && <Trades lookback={lookback} />}
        {kept > 0 && (
          <p className="notice notice--warning" role="status">
            {kept} 項的成本後來又改過，保留現在的數字。
          </p>
        )}
        {teaching.length > 0 && (
          <section className="stack" aria-label="下次怎麼報">
            <h2>下次怎麼報</h2>
            <ul className="teach-list">
              {teaching.map((trade) => (
                <LearnCosts key={trade.trade} caseId={caseId} trade={trade} sample={lookback.sample} onChanged={onChanged} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}

const sampleTrades: SketchRow[] = [
  { name: '木作', detail: '報 12 萬，花 14 萬', end: '少報 2 萬' },
  { name: '水電', detail: '報 8 萬，花 8 萬', end: '剛好' },
  { name: '油漆', detail: '報 6 萬，花 5 萬', end: '多報 1 萬' },
]

function NotYet({ caseId, lookback }: { caseId: number; lookback: CaseLookback }) {
  if (!lookback.report) {
    return <p className="empty desk__main">這案沒有簽過報價，沒有東西可以對照。</p>
  }
  return (
    <div className="desk__main">
      <EmptySketch
        title="驗收後就看得出哪個工種報少了"
        rows={sampleTrades}
        action={
          <Link className="button button--primary" to={caseMarginPath(caseId, false)}>
            看現在的預估毛利
          </Link>
        }
      />
    </div>
  )
}

function CaseLookbackPage() {
  const caseId = Number(useParams().caseId)
  const { value: lookback, phase, missing, error, reload, set } = useLoaded(`lookback-${caseId}`, () => caseLookbackApi.get(caseId))
  if (missing) {
    return <MissingCasePage title={lookbackName} />
  }
  return (
    <main className="page page--wide desk lookback-page">
      <PageHeader title={lookbackName} backTo={`/cases/${caseId}?tab=expenses`} />
      {phase === 'loading' && <p className="muted">載入中…</p>}
      {phase === 'failed' && <LoadRetryNotice text={`讀不到這案的支出：${error}`} onRetry={reload} />}
      {lookback && (lookback.report?.completed ? <Lookback caseId={caseId} lookback={lookback} onChanged={set} /> : <NotYet caseId={caseId} lookback={lookback} />)}
    </main>
  )
}

export default CaseLookbackPage
