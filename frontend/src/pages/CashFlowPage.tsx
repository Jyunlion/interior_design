import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CashBalance, CashFlow } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CashBalanceCard from '../components/cash/CashBalanceCard.tsx'
import CashPicture from '../components/cash/CashPicture.tsx'
import CashRescue from '../components/cash/CashRescue.tsx'
import CashWeeks from '../components/cash/CashWeeks.tsx'
import CashFlowGaps from '../components/CashFlowGaps.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { forgetPhoneBalance, phoneBalance } from '../lib/cashBalance.ts'
import { weekBalances, type CashFlowMode } from '../lib/cashFlow.ts'
import { gapsText } from '../lib/cashFlowGaps.ts'
import { cashOutlook, dayBalances, type CashOutlook, type DayBalance } from '../lib/cashPicture.ts'
import { monthDay } from '../lib/dateText.ts'
import { studioCostsPath } from '../lib/studioCosts.ts'
import { useMoneyLoad } from '../lib/useMoneyLoad.ts'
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

async function withPhoneBalance(loading: Promise<CashFlow>): Promise<CashFlow> {
  const flow = await loading
  const amount = phoneBalance()
  if (amount === null) {
    return flow
  }
  const balance = flow.balance ?? (await api.saveCashBalance({ amount, fromPhone: true }).catch(() => null))
  if (balance) {
    forgetPhoneBalance()
  }
  return { ...flow, balance }
}

function CashFlowPage() {
  const [flow, setFlow] = useState<CashFlow | null>(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<CashFlowMode>('all')
  const known = flow?.balance != null
  const opening = flow?.balance?.now ?? 0

  const { load, changed } = useMoneyLoad(
    'cash-flow',
    () => withPhoneBalance(api.cashFlow(forecastDays)),
    (loaded) => {
      setFlow(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  const forecast = useMemo(() => {
    if (!flow) {
      return null
    }
    const days = dayBalances(flow, opening, mode)
    return { flow, days, rows: weekBalances(flow.weeks, opening, mode), outlook: cashOutlook(days, flow, mode) }
  }, [flow, opening, mode])

  function showBalance(balance: CashBalance) {
    changed()
    setFlow((current) => current && { ...current, balance })
  }

  return (
    <main className="page page--with-bar page--wide desk cash-flow">
      <PageHeader title="現金流預估" backTo="/money" />
      <ErrorText message={error} />
      {forecast && (
        <>
          <section className="card cash-now" aria-label={`未來 ${forecastDays} 天的帳上餘額`}>
            <CashBalanceCard balance={forecast.flow.balance} today={forecast.flow.today} onSaved={showBalance} onCostSaved={load} />
            <p className="cash-now__answer" role="status">
              <Answer days={forecast.days} known={known} outlook={forecast.outlook} />
              {mode === 'all' && gapsText(forecast.flow) && <a href="#cash-gaps">{gapsText(forecast.flow)}</a>}
              {(forecast.flow.studioCostCount ?? 0) === 0 && <Link to={studioCostsPath}>房租、薪水也算進來</Link>}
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
            {(forecast.flow.studioCostCount ?? 0) > 0 && (
              <div className="group">
                <Link className="group__link" to={studioCostsPath}>
                  <span className="group__title">工作室開銷</span>
                  <span className="group__aside">
                    每月約 <Money amount={forecast.flow.studioCostMonthly ?? 0} />
                  </span>
                </Link>
              </div>
            )}
            <CashFlowGaps flow={forecast.flow} />
            <HelpFold topic="確定與估計怎麼算">
              <strong>確定</strong>：已請款、到期的保留款、記了還沒付的支出、工作室開銷；<strong>估計</strong>：還沒請款的期款、師傅請款待核對、談好還沒請款的工錢；還沒談好的照報價成本估。逾期 30 天內的當成今天收到；逾期更久的改算估計，先排在兩週後，「只看確定」不算。支出和案件「預估毛利」用同一份工種成本。
            </HelpFold>
          </div>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default CashFlowPage
