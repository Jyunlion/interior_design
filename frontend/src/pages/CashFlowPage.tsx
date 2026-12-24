import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CashFlow, CashFlowItem } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CashFlowGaps from '../components/CashFlowGaps.tsx'
import ErrorText from '../components/ErrorText.tsx'
import MoneyReading from '../components/MoneyReading.tsx'
import HelpFold from '../components/HelpFold.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import {
  firstShortfall,
  itemDay,
  itemLink,
  itemNote,
  loadOpeningBalance,
  lowestBalance,
  openingBalanceOf,
  outgoingParts,
  saveOpeningBalance,
  weekBalances,
  weekLabel,
  type CashFlowMode,
  type WeekBalance,
} from '../lib/cashFlow.ts'
import { moneyExample } from '../lib/format.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/cash-flow-desk.css'

const forecastDays = 60

const modes: { key: CashFlowMode; label: string }[] = [
  { key: 'all', label: '含估計' },
  { key: 'confirmed', label: '只看確定' },
]

function SignedMoney({ amount, direction }: { amount: number; direction: 'in' | 'out' }) {
  return (
    <span className={direction === 'in' ? 'cash-in' : 'cash-out'}>
      {direction === 'in' ? '+' : '−'}
      <Money amount={amount} />
    </span>
  )
}

function ItemRow({ item }: { item: CashFlowItem }) {
  return (
    <li>
      <Link className="group__link" to={itemLink(item)}>
        <span className="group__main">
          <span className="group__title">
            {item.caseName}・{item.label}
          </span>
          <span className="row">
            <span className="muted">{itemDay(item)}</span>
            {item.overdue && <span className="badge badge--overdue">逾期</span>}
            {item.estimated ? <span className="badge badge--estimate">估計</span> : <span className="badge">確定</span>}
            <span className="muted">{itemNote(item)}</span>
          </span>
        </span>
        <SignedMoney amount={item.amount} direction={item.direction} />
      </Link>
    </li>
  )
}

function WeekCard({ row, current, mode }: { row: WeekBalance; current: boolean; mode: CashFlowMode }) {
  const { week } = row
  const short = row.balance < 0
  return (
    <section className={`card stack cash-week${short ? ' cash-week--short' : ''}`} aria-label={`${weekLabel(week)} 這週`}>
      <div className="row cash-week__head">
        <strong>
          {weekLabel(week)}
          {current && <span className="muted">（本週）</span>}
        </strong>
        <span className={short ? 'text-danger' : ''}>
          週末結餘 <Money amount={row.balance} />
        </span>
      </div>
      {(row.moneyIn > 0 || row.moneyOut > 0) && (
        <dl className="cash-week__lines">
          <div>
            <dt>收</dt>
            <dd>
              <SignedMoney amount={row.moneyIn} direction="in" />
              {mode === 'all' && week.estimatedIn > 0 && (
                <span className="muted">
                  含估計 <Money amount={week.estimatedIn} />
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt>付</dt>
            <dd>
              <SignedMoney amount={row.moneyOut} direction="out" />
              {mode === 'all' && week.estimatedOut > 0 && (
                <span className="muted">
                  含估計 <Money amount={week.estimatedOut} />
                </span>
              )}
            </dd>
          </div>
        </dl>
      )}
      {row.items.length > 0 ? (
        <details>
          <summary>明細 {row.items.length} 筆</summary>
          {outgoingParts(row.items).map((part) => (
            <p key={part} className="hint">
              {part}
            </p>
          ))}
          <ul className="group cash-week__items">
            {row.items.map((item, index) => (
              <ItemRow key={`${item.kind}-${item.caseId}-${item.label}-${index}`} item={item} />
            ))}
          </ul>
        </details>
      ) : (
        <p className="muted">這週沒有預計的收付。</p>
      )}
    </section>
  )
}

function Outlook({ rows, opening, incomplete }: { rows: WeekBalance[]; opening: number; incomplete: boolean }) {
  const shortfall = firstShortfall(rows)
  const caveat = incomplete ? '還有支出沒算進來，見下面。' : ''
  if (shortfall) {
    return (
      <p className="notice notice--danger" role="status">
        <strong>{weekLabel(shortfall.week)} 這週會缺錢</strong>：週末結餘 <Money amount={shortfall.balance} />，最低到 <Money amount={lowestBalance(rows)} />
        。可以提早請款或和師傅約晚一點付。{caveat}
      </p>
    )
  }
  return (
    <p className="notice" role="status">
      未來 {forecastDays} 天每週結餘都在 0 以上{opening === 0 ? '（從 0 起算）' : ''}。{caveat}
    </p>
  )
}

function CashFlowPage() {
  const [flow, setFlow] = useState<CashFlow | null>(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<CashFlowMode>('all')
  const wide = useWideScreen()
  const [openingText, setOpeningText] = useState(loadOpeningBalance)
  const parsedOpening = openingBalanceOf(openingText)
  const opening = parsedOpening ?? openingBalanceOf(loadOpeningBalance()) ?? 0

  useEffect(() => {
    api
      .cashFlow(forecastDays)
      .then(setFlow)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  const rows = useMemo(() => (flow ? weekBalances(flow.weeks, opening, mode) : []), [flow, opening, mode])

  function changeOpening(text: string) {
    setOpeningText(text)
    if (openingBalanceOf(text) !== null) {
      saveOpeningBalance(text)
    }
  }

  return (
    <main className="page page--with-bar page--wide desk">
      <PageHeader title="現金流預估" backTo="/money" />
      <ErrorText message={error} />
      {flow && (
        <>
          <div className="desk__side">
            <p className="hint">
              未來 {forecastDays} 天（{weekLabel({ start: flow.today, end: flow.until })}）
            </p>
            <label className="field">
              <span>目前帳上現金（選填）</span>
              <input
                className="input"
                inputMode="numeric"
                placeholder="不填就從 0 起算"
                value={openingText}
                onChange={(e) => changeOpening(e.target.value)}
              />
            </label>
            <MoneyReading text={openingText} explained />
            <ErrorText message={parsedOpening === null ? moneyExample : ''} />
            <p className="hint">{wide ? '只存在這台裝置。' : '只存在這支手機。'}</p>
            <div className="segmented segmented--4" role="group" aria-label="估計金額">
              {modes.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className={`segmented__option${mode === m.key ? ' segmented__option--active' : ''}`}
                  aria-pressed={mode === m.key}
                  onClick={() => setMode(m.key)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <HelpFold topic="確定與估計怎麼算">
              <strong>確定</strong>：已請款、到期的保留款、記了還沒付的支出；<strong>估計</strong>：還沒請款的期款、師傅請款待核對、談好還沒請款的工錢；還沒談好的照報價成本估。支出和案件「預估毛利」用同一份工種成本。
            </HelpFold>
            <section className="figures" aria-label="60 天合計">
              <div className="figure">
                <span className="figure__label">預計收入</span>
                <Money className="figure__value" amount={flow.confirmedIn + (mode === 'all' ? flow.estimatedIn : 0)} />
                <span className="muted">
                  確定 <Money amount={flow.confirmedIn} />
                </span>
              </div>
              <div className="figure">
                <span className="figure__label">預計支出</span>
                <Money className="figure__value" amount={flow.confirmedOut + (mode === 'all' ? flow.estimatedOut : 0)} />
                <span className="muted">
                  確定 <Money amount={flow.confirmedOut} />
                </span>
              </div>
            </section>
            <Outlook rows={rows} opening={opening} incomplete={mode === 'all' && flow.undatedOut.length + flow.missingCosts.length > 0} />
            <CashFlowGaps undated={flow.undatedOut} missing={flow.missingCosts} />
          </div>
          <div className="desk__main cash-weeks">
            {rows.map((row, index) => (
              <WeekCard key={row.week.start} row={row} current={index === 0} mode={mode} />
            ))}
            {flow.unscheduledCount > 0 && (
              <p className="hint">
                另有 {flow.unscheduledCount} 筆還沒請款的款項（<Money amount={flow.unscheduledAmount} />
                ）沒有日期可推算，沒列入；在案件填「預計開工」與「預計完工」就會依工期估計。
              </p>
            )}
          </div>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default CashFlowPage
