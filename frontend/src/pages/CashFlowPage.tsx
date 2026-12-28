import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { CashBalance, CashFlow } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CashBalanceCard from '../components/cash/CashBalanceCard.tsx'
import CashPicture from '../components/cash/CashPicture.tsx'
import CashRescue from '../components/cash/CashRescue.tsx'
import CashWeeks from '../components/cash/CashWeeks.tsx'
import NextCaseCard from '../components/cash/NextCaseCard.tsx'
import NextCaseSheet from '../components/cash/NextCaseSheet.tsx'
import TrialBar from '../components/cash/TrialBar.tsx'
import TrialChanges from '../components/cash/TrialChanges.tsx'
import TrialDay from '../components/cash/TrialDay.tsx'
import TrialHead from '../components/cash/TrialHead.tsx'
import TrialSheet from '../components/cash/TrialSheet.tsx'
import CashFlowGaps from '../components/CashFlowGaps.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import UndoNotice from '../components/UndoNotice.tsx'
import { forgetPhoneBalance, phoneBalance } from '../lib/cashBalance.ts'
import { weekBalances, type CashFlowMode } from '../lib/cashFlow.ts'
import { gapsText } from '../lib/cashFlowGaps.ts'
import { cashOutlook, dayBalances, type CashOutlook, type DayBalance } from '../lib/cashPicture.ts'
import { nextCaseKey, trialDifference, type TrialEntry, type TrialRecord } from '../lib/cashTrial.ts'
import { monthDay } from '../lib/dateText.ts'
import { nextCaseAnswer, type NextCase } from '../lib/nextCase.ts'
import { startAdvice } from '../lib/nextCaseStart.ts'
import { studioCostsPath } from '../lib/studioCosts.ts'
import { useCashTrial } from '../lib/useCashTrial.ts'
import { useMoneyLoad } from '../lib/useMoneyLoad.ts'
import '../styles/cash-flow.css'
import '../styles/cash-trial.css'
import { reportsApi } from '../api/reports.ts'
import { errorMessage } from '../api/request.ts'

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

function CaseAnswer({ recorded, tried, known, plan, onStart }: { recorded: Forecast; tried: Forecast; known: boolean; plan: NextCase; onStart: (startOn: string) => void }) {
  const advice = useMemo(() => startAdvice(plan, recorded.days, tried.days, known), [plan, recorded.days, tried.days, known])
  const startOn = advice?.startOn
  const { short, verdict, low, compared } = nextCaseAnswer(recorded, tried, known)
  return (
    <>
      <strong className={short ? 'text-danger' : undefined}>
        <span>{verdict}</span>
        {low && <span>{low}</span>}
      </strong>
      <span>{compared}</span>
      {advice && <span className="start-advice">{advice.text}</span>}
      {startOn && (
        <button type="button" className="button button--secondary button--small start-advice__try" onClick={() => onStart(startOn)}>
          改成 {monthDay(startOn)} 開工看看
        </button>
      )}
    </>
  )
}

type Forecast = ReturnType<typeof forecastOf>

function forecastOf(flow: CashFlow, opening: number, mode: CashFlowMode) {
  const days = dayBalances(flow, opening, mode)
  return { flow, days, rows: weekBalances(flow.weeks, opening, mode), outlook: cashOutlook(days, flow, mode) }
}

async function withPhoneBalance(loading: Promise<CashFlow>): Promise<CashFlow> {
  const flow = await loading
  const amount = phoneBalance()
  if (amount === null) {
    return flow
  }
  const balance = flow.balance ?? (await reportsApi.saveCashBalance({ amount, fromPhone: true }).catch(() => null))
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

  const trial = useCashTrial(flow)
  const { load, changed } = useMoneyLoad(
    `cash-flow/${trial.days}`,
    () => withPhoneBalance(reportsApi.cashFlow(trial.days)),
    (loaded) => {
      setFlow(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  const [searchParams, setSearchParams] = useSearchParams()
  const askedRow = searchParams.get('try')
  const [planning, setPlanning] = useState(false)
  const [open, setOpen] = useState<TrialEntry | { on: string } | null>(null)
  const [pickedDay, setPickedDay] = useState<string | null>(null)
  const recorded = useMemo(() => trial.base && forecastOf(trial.base, opening, mode), [trial.base, opening, mode])
  const tried = useMemo(() => trial.result && forecastOf(trial.result.flow, opening, mode), [trial.result, opening, mode])
  const forecast = tried ?? recorded
  const plan = trial.nextChange?.nextCase ?? null
  const taking = plan?.on === true && !trial.waiting

  function openEntry(entry: TrialEntry | { on: string } | null) {
    if (entry && 'source' in entry && entry.source === 'next_case') {
      setPlanning(true)
      return
    }
    setOpen(entry)
  }

  function openRecord(record: TrialRecord) {
    openEntry(trial.result?.entries.get(record) ?? null)
  }

  function closePlan() {
    setPlanning(false)
    if (askedRow !== null) {
      setSearchParams({}, { replace: true })
    }
  }

  function takeCase(nextCase: NextCase) {
    trial.change({ key: nextCaseKey, nextCase })
    closePlan()
  }

  function endTrial() {
    setPickedDay(null)
    trial.end()
  }

  function showBalance(balance: CashBalance) {
    changed()
    setFlow((current) => current && { ...current, balance })
  }

  return (
    <main className={`page page--with-bar page--wide desk cash-flow${trial.result ? ' cash-flow--trial' : ''}`}>
      <PageHeader title="現金流預估" backTo="/money" />
      <ErrorText message={error} />
      {forecast && recorded && (
        <>
          {!tried && <UndoNotice removal={trial.ended} reveal />}
          <section className={`card cash-now${tried ? ' cash-now--trial' : ''}`} aria-label={`未來 ${forecast.flow.days} 天的帳上餘額`}>
            {tried ? <TrialHead opening={known ? opening : null} /> : <CashBalanceCard balance={forecast.flow.balance} today={forecast.flow.today} onSaved={showBalance} onCostSaved={load} />}
            <p className="cash-now__answer" role="status">
              {taking && tried && plan ? <CaseAnswer recorded={recorded} tried={tried} known={known} plan={plan} onStart={(startOn) => takeCase({ ...plan, startOn })} /> : <Answer days={forecast.days} known={known} outlook={forecast.outlook} />}
              {mode === 'all' && gapsText(forecast.flow) && <a href="#cash-gaps">{gapsText(forecast.flow)}</a>}
              {!tried && (forecast.flow.studioCostCount ?? 0) === 0 && <Link to={studioCostsPath}>房租、薪水也算進來</Link>}
            </p>
            <CashPicture days={forecast.days} opening={opening} known={known} outlook={forecast.outlook} original={tried ? recorded : undefined} onPickDay={tried ? setPickedDay : undefined} />
            {trial.result && pickedDay && <TrialDay on={pickedDay} result={trial.result} mode={mode} onOpen={openEntry} onAdd={() => setOpen({ on: pickedDay })} />}
            <div className="segmented segmented--4 cash-now__modes" role="group" aria-label="估計金額">
              {modes.map((m) => (
                <button key={m.key} type="button" className={`segmented__option${mode === m.key ? ' segmented__option--active' : ''}`} aria-pressed={mode === m.key} onClick={() => setMode(m.key)}>
                  {m.label}
                </button>
              ))}
            </div>
            {!tried && (
              <div className="cash-now__try">
                <button type="button" className="button button--secondary" onClick={trial.start}>
                  試算晚收、先付
                </button>
                <button type="button" className="button button--secondary" onClick={() => setPlanning(true)}>
                  再接一案看看
                </button>
              </div>
            )}
          </section>
          {trial.result && (
            <div className="trial-side">
              {plan && trial.nextChange && (
                <NextCaseCard change={trial.nextChange} plan={plan} result={trial.result} waiting={trial.waiting} failed={error !== ''} onRetry={load} onChange={trial.change} onEdit={() => setPlanning(true)} onRemove={trial.removal.remove} />
              )}
              <TrialChanges result={trial.result} removal={trial.removal} mode={mode} onOpen={openEntry} />
            </div>
          )}
          {!tried && known && forecast.outlook.firstShort !== null && <CashRescue flow={forecast.flow} days={forecast.days} firstShort={forecast.outlook.firstShort} mode={mode} />}
          <CashWeeks flow={forecast.flow} rows={forecast.rows} days={forecast.days} mode={mode} known={known} trial={trial.result ? { original: recorded.rows, entries: trial.result.entries, onOpen: openEntry } : undefined} />
          <div className="stack cash-gaps" id="cash-gaps">
            {!tried && (forecast.flow.studioCostCount ?? 0) > 0 && (
              <div className="group">
                <Link className="group__link" to={studioCostsPath}>
                  <span className="group__title">工作室開銷</span>
                  <span className="group__aside">
                    每月約 <Money amount={forecast.flow.studioCostMonthly ?? 0} />
                  </span>
                </Link>
              </div>
            )}
            <CashFlowGaps flow={forecast.flow} onTry={tried ? openRecord : undefined} />
            <HelpFold topic="確定與估計怎麼算">
              <strong>確定</strong>：已請款、到期的保留款、記了還沒付的支出、工作室開銷；<strong>估計</strong>：還沒請款的期款、師傅請款待核對、談好還沒請款的工錢；還沒談好的照報價成本估。逾期 30 天內的當成今天收到；逾期更久的改算估計，先排在兩週後，「只看確定」不算。支出和案件「預估毛利」用同一份工種成本。
            </HelpFold>
          </div>
        </>
      )}
      {tried && recorded && open && (
        <TrialSheet entry={'key' in open ? open : null} startOn={open.on ?? ''} today={tried.flow.today} until={tried.flow.until} onApply={trial.change} onClose={() => setOpen(null)} />
      )}
      {flow && (planning || askedRow !== null) && <NextCaseSheet plan={plan} row={askedRow} today={flow.today} onApply={takeCase} onClose={closePlan} />}
      {tried && recorded ? <TrialBar text={trial.result?.changed.length || taking ? trialDifference(recorded, tried, known) : '點一筆收付來改，或加一筆'} onEnd={endTrial} onAdd={() => setOpen({ on: '' })} onAddCase={plan ? undefined : () => setPlanning(true)} /> : <AppNav />}
    </main>
  )
}

export default CashFlowPage
