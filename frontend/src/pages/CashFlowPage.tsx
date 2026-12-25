import { useEffect, useMemo, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CashFlow } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CashPicture from '../components/cash/CashPicture.tsx'
import CashRescue from '../components/cash/CashRescue.tsx'
import CashWeeks from '../components/cash/CashWeeks.tsx'
import CashFlowGaps from '../components/CashFlowGaps.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import Money from '../components/Money.tsx'
import MoneyField from '../components/MoneyField.tsx'
import MoneyReading from '../components/MoneyReading.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { loadOpeningBalance, openingBalanceOf, saveOpeningBalance, weekBalances, type CashFlowMode } from '../lib/cashFlow.ts'
import { cashOutlook, dayBalances, type CashOutlook, type DayBalance } from '../lib/cashPicture.ts'
import { monthDay } from '../lib/dateText.ts'
import { moneyExample } from '../lib/format.ts'
import '../styles/cash-flow.css'

const forecastDays = 60

const modes: { key: CashFlowMode; label: string }[] = [
  { key: 'all', label: '含估計' },
  { key: 'confirmed', label: '只看確定' },
]

function Answer({ days, known, outlook: { lowest, firstShort } }: { days: DayBalance[]; known: boolean; outlook: CashOutlook }) {
  const low = days[lowest]
  const lastDay = monthDay(days[days.length - 1].on)
  if (!known) {
    return (
      <>
        {low.balance < 0 ? (
          <strong>
            <span>
              帳上要有 <Money amount={Math.abs(low.balance)} />
            </span>{' '}
            <span>才夠付到 {lastDay}</span>
          </strong>
        ) : (
          <strong>帳上就算是 0，也夠付到 {lastDay}</strong>
        )}
        <span className="muted">還沒填帳上現金，下圖從 0 起算。</span>
      </>
    )
  }
  if (firstShort === null) {
    return (
      <strong>
        <span>到 {lastDay} 都夠付，</span>
        <span>
          最低剩 <Money amount={low.balance} />
        </span>
      </strong>
    )
  }
  return (
    <strong className="text-danger">
      <span>{firstShort === 0 ? '今天' : `${monthDay(days[firstShort].on)} `}起錢不夠，</span>
      <span>
        最多差 <Money amount={Math.abs(low.balance)} />
      </span>
    </strong>
  )
}

function CashFlowPage() {
  const [flow, setFlow] = useState<CashFlow | null>(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<CashFlowMode>('all')
  const [openingText, setOpeningText] = useState(loadOpeningBalance)
  const parsedOpening = openingBalanceOf(openingText)
  const usedText = parsedOpening === null ? loadOpeningBalance() : openingText
  const known = usedText.trim() !== ''
  const opening = openingBalanceOf(usedText) ?? 0

  useEffect(() => {
    api
      .cashFlow(forecastDays)
      .then(setFlow)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  const forecast = useMemo(() => {
    if (!flow) {
      return null
    }
    const days = dayBalances(flow, opening, mode)
    return { flow, days, rows: weekBalances(flow.weeks, opening, mode), outlook: cashOutlook(days, flow, mode) }
  }, [flow, opening, mode])

  function changeOpening(text: string) {
    setOpeningText(text)
    if (openingBalanceOf(text) !== null) {
      saveOpeningBalance(text)
    }
  }

  return (
    <main className="page page--with-bar page--wide desk cash-flow">
      <PageHeader title="現金流預估" backTo="/money" />
      <ErrorText message={error} />
      {forecast && (
        <>
          <section className="card cash-now" aria-label={`未來 ${forecastDays} 天的帳上餘額`}>
            <div className={`cash-now__balance${known ? '' : ' cash-now__balance--empty'}`}>
              <MoneyField label="目前帳上現金" value={openingText} onChange={changeOpening}>
                <span className="muted">只存在這台裝置</span>
              </MoneyField>
              <MoneyReading text={openingText} explained />
              <ErrorText message={parsedOpening === null ? moneyExample : ''} />
            </div>
            <p className="cash-now__answer" role="status">
              <Answer days={forecast.days} known={known} outlook={forecast.outlook} />
              {mode === 'all' && forecast.flow.undatedOut.length + forecast.flow.missingCosts.length > 0 && <a href="#cash-gaps">還有支出沒算進來</a>}
            </p>
            <CashPicture days={forecast.days} opening={opening} known={known} outlook={forecast.outlook} />
            <div className="segmented segmented--4 cash-now__modes" role="group" aria-label="估計金額">
              {modes.map((m) => (
                <button key={m.key} type="button" className={`segmented__option${mode === m.key ? ' segmented__option--active' : ''}`} aria-pressed={mode === m.key} onClick={() => setMode(m.key)}>
                  {m.label}
                </button>
              ))}
            </div>
          </section>
          {known && forecast.outlook.firstShort !== null && <CashRescue flow={forecast.flow} days={forecast.days} firstShort={forecast.outlook.firstShort} mode={mode} />}
          <CashWeeks flow={forecast.flow} rows={forecast.rows} days={forecast.days} mode={mode} known={known} />
          <div className="stack cash-gaps" id="cash-gaps">
            <CashFlowGaps undated={forecast.flow.undatedOut} missing={forecast.flow.missingCosts} />
            <HelpFold topic="確定與估計怎麼算">
              <strong>確定</strong>：已請款、到期的保留款、記了還沒付的支出；<strong>估計</strong>：還沒請款的期款、師傅請款待核對、談好還沒請款的工錢；還沒談好的照報價成本估。逾期還沒收的當成今天收到。支出和案件「預估毛利」用同一份工種成本。
            </HelpFold>
          </div>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default CashFlowPage
