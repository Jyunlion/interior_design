import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Case } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import BackupReminder from '../components/BackupReminder.tsx'
import StudioSetupCard from '../components/StudioSetupCard.tsx'
import DueTodos from '../components/DueTodos.tsx'
import TodayTasks from '../components/TodayTasks.tsx'
import RecentActivity from '../components/RecentActivity.tsx'
import TapeMeasure from '../components/TapeMeasure.tsx'
import UpcomingCrews from '../components/UpcomingCrews.tsx'
import UpcomingAppointments from '../components/UpcomingAppointments.tsx'
import TomorrowReminders from '../components/TomorrowReminders.tsx'
import IntakeNotice from '../components/IntakeNotice.tsx'
import FirstDayGuide from '../components/FirstDayGuide.tsx'
import { useFirstDay } from '../lib/useFirstDay.ts'
import CaseRemindButton from '../components/CaseRemindButton.tsx'
import { cardFlags, caseCardPath, caseStage, caseStageLabel, caseStages, matchesQuery, needsAttention, waitingClientAnchor, type CaseStage } from '../lib/attention.ts'
import { focusCounts, focusLabels, focusPath, focusReason, todayTaskRowId, type TodayFocus } from '../lib/todayTasks.ts'
import { netReceived } from '../lib/settlement.ts'
import { revealField, revealHeading } from '../lib/reveal.ts'
import '../styles/case-list.css'

type CardProps = { c: Case; focus: TodayFocus | null; onReminded: (caseId: number) => void }

function CaseCard({ c, focus, onReminded }: CardProps) {
  const { shown, more } = cardFlags(c, focus)
  const stage = caseStage(c)
  return (
    <li>
      <Link className="case-card" to={focus ? focusPath(c, focus) : caseCardPath(c)}>
        <span className="case-card__top">
          <span className="group__main">
            <span className="group__title">{c.name}</span>
            <span className="muted">{[c.clientName, c.address].filter(Boolean).join('，')}</span>
          </span>
          <span className={`case-card__stage case-card__stage--${stage}`}>{caseStageLabel(stage)}</span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </span>
        {focus && <span className="case-card__reason">{focusReason(c, focus)}</span>}
        {c.summary.contractTotal > 0 ? (
          <TapeMeasure total={c.summary.contractTotal} filled={netReceived(c.summary)} />
        ) : (
          <span className="hint">還沒有業主確認的報價</span>
        )}
        {shown.length > 0 && (
          <span className="case-card__flags">
            {shown.map((flag) => (
              <span key={flag.label} className={`badge${flag.tone === 'info' ? '' : ` badge--${flag.tone === 'danger' ? 'overdue' : 'attention'}`}`}>
                {flag.label}
              </span>
            ))}
            {more > 0 && <span className="case-card__more">還有 {more} 項</span>}
          </span>
        )}
      </Link>
      {c.summary.clientRemindsDue === 1 &&
        (c.summary.clientRemindsExpired ? (
          <div className="case-card__remind">
            <Link className="button button--primary button--small" to={`/cases/${c.id}#${waitingClientAnchor}`} aria-label={`已過期，先延長期限：${c.name}`}>
              已過期，先延長期限
            </Link>
          </div>
        ) : (
          <CaseRemindButton caseData={c} onReminded={onReminded} />
        ))}
    </li>
  )
}

function matchesFocus(c: Case, focus: TodayFocus | null): boolean {
  return !focus || focusCounts[focus](c.summary) > 0
}

const focusEmpty: Record<TodayFocus, string> = {
  crewIssuesWaiting: '目前沒有停下來等你回覆的師傅。',
  crewIssues: '目前沒有待處理的現場問題。',
  drawingUpdates: '改過的圖面和施工內容，快進場和施工中的師傅都看過了。',
  crewChangeDrafts: '目前沒有讓師傅停工等著的變更單草稿。',
  crewResults: '業主的回覆都告訴師傅了。',
  unsentShares: '做好的連結都傳給業主了。',
  selectionsToRedo: '目前沒有業主都不喜歡、要補選項的選材。',
  selectionsToPrice: '目前沒有還沒開變更單的選材價差。',
  changeDrafts: '目前沒有還沒傳給業主的變更單草稿。',
  quoteCredit: '目前沒有因為設計費折抵變了而不能簽的報價。',
  delayRisk: '目前沒有可能延誤的案件。',
  crewReadiness: '接下來 7 天進場的工班沒有缺東西。',
  warrantyCheckin: '目前沒有保固快到期、還沒邀業主檢查的案件。',
  remind: '目前沒有該提醒業主的案件。',
  drawings: '目前沒有等業主確認超過 3 天的圖面。',
  unpaidLabor: '目前沒有還沒記工資的點工。',
  feedback: '目前沒有等回饋的驗收案件。',
  crewClaims: '目前沒有待核對的師傅請款。',
  clientReplies: '目前沒有待看的業主回覆。',
  clientItems: '目前沒有快到期的業主自備品。',
  materialOrders: '目前沒有逾期或晚於進場的材料。',
  crewInsurance: '目前沒有意外險快到期的排程師傅。',
  crewDone: '目前沒有等確認的師傅完工回報。',
  designSteps: '目前沒有快到期的設計步驟。',
  selectionsToOrder: '目前沒有這幾天要下訂的選材。',
}

function CaseListPage() {
  const [cases, setCases] = useState<Case[] | null>(null)
  const [query, setQuery] = useState('')
  const [stage, setStage] = useState<CaseStage | 'all'>('all')
  const [focus, setFocus] = useState<TodayFocus | null>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const archived = searchParams.get('archived') === 'true'
  const filtered = useRef<HTMLHeadingElement>(null)
  const leftFocus = useRef<TodayFocus | null>(null)

  useEffect(() => {
    api
      .listCases(archived)
      .then(setCases)
      .catch((failure) => setError(errorMessage(failure)))
  }, [archived])

  useEffect(() => {
    if (focus) {
      leftFocus.current = focus
      revealHeading(filtered.current)
    } else if (leftFocus.current) {
      revealField(document.getElementById(todayTaskRowId(leftFocus.current)))
      leftFocus.current = null
    }
  }, [focus])

  async function handleLogout() {
    await api.logout().catch(() => undefined)
    navigate('/login')
  }

  function markReminded(caseId: number) {
    setCases((current) =>
      (current ?? []).map((c) => (c.id === caseId ? { ...c, summary: { ...c.summary, clientRemindsDue: Math.max((c.summary.clientRemindsDue ?? 0) - 1, 0) } } : c)),
    )
  }

  const showTodayTasks = !archived && !query && stage === 'all'
  const showHomeWidgets = showTodayTasks && !focus
  const visible = (cases ?? []).filter(
    (c) => matchesQuery(c, query) && (stage === 'all' || caseStage(c) === stage) && matchesFocus(c, focus),
  )
  const urgent = archived ? [] : focus ? visible : visible.filter(needsAttention)
  const others = visible.filter((c) => !urgent.includes(c))
  const firstDay = useFirstDay(cases, showHomeWidgets)

  return (
    <main className="page page--with-bar">
      <PageHeader title={archived ? '已封存案件' : '案件'} backTo={archived ? '/' : undefined} />
      <ErrorText message={error} />
      {cases?.length === 0 && (archived || firstDay === null) && (
        <p className="empty">{archived ? '沒有已封存的案件。' : '還沒有案件，先新增一個吧。'}</p>
      )}
      {cases && cases.length > 3 && (
        <>
          <input className="input" type="search" aria-label="搜尋案件" placeholder="搜尋案名、業主、地址" value={query} onChange={(e) => setQuery(e.target.value)} />
          {!archived && (
            <div className="segmented segmented--4" role="group" aria-label="依階段篩選">
              {caseStages.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={stage === option.key}
                  className={`segmented__option${stage === option.key ? ' segmented__option--active' : ''}`}
                  onClick={() => setStage(option.key)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {!archived && focus && (
        <div className="chip-row" role="group" aria-label="快速篩選">
          <button type="button" aria-pressed="true" className="chip-link chip-link--active" onClick={() => setFocus(null)}>
            {focusLabels[focus]} ✕
          </button>
        </div>
      )}
      {firstDay && <FirstDayGuide studio={firstDay.studio} cases={cases ?? []} />}
      {showTodayTasks && cases && <TodayTasks cases={cases} focus={focus} onFocus={setFocus} />}
      {!archived && showHomeWidgets && firstDay === null && <StudioSetupCard />}
      {!archived && showHomeWidgets && <DueTodos />}
      {!archived && showHomeWidgets && <IntakeNotice />}
      {!archived && showHomeWidgets && <UpcomingAppointments />}
      {!archived && showHomeWidgets && <UpcomingCrews />}
      {!archived && showHomeWidgets && <TomorrowReminders />}
      {!archived && showHomeWidgets && <BackupReminder />}
      {cases && cases.length > 0 && visible.length === 0 && (
        <p className="empty">{query.trim() ? `找不到符合「${query.trim()}」的案件。` : focus ? focusEmpty[focus] : '這個階段沒有案件。'}</p>
      )}
      {query.trim() && (
        <Link className="button button--quiet" to={`/search?q=${encodeURIComponent(query.trim())}`}>
          在日誌、變更單、待辦等所有紀錄搜尋「{query.trim()}」
        </Link>
      )}
      {urgent.length > 0 && (
        <>
          <div className="case-list__head">
            <h2 ref={filtered} tabIndex={focus ? -1 : undefined} className="section-title case-list__title">
              {focus ? focusLabels[focus] : '需要處理'} <span className="muted">{urgent.length} 案</span>
            </h2>
            {focus && (
              <button type="button" className="button button--quiet button--small" onClick={() => setFocus(null)}>
                看全部案件
              </button>
            )}
          </div>
          <ul className="group">
            {urgent.map((c) => (
              <CaseCard key={c.id} c={c} focus={focus} onReminded={markReminded} />
            ))}
          </ul>
        </>
      )}
      {!archived && showHomeWidgets && <RecentActivity />}
      {others.length > 0 && (
        <>
          {urgent.length > 0 && <h2 className="section-title">其他案件</h2>}
          <ul className="group">
            {others.map((c) => (
              <CaseCard key={c.id} c={c} focus={focus} onReminded={markReminded} />
            ))}
          </ul>
        </>
      )}
      <div className="button-row button-row--split button-row--links">
        {!archived && (
          <button type="button" className="button button--quiet" onClick={() => setSearchParams({ archived: 'true' })}>
            已封存案件
          </button>
        )}
        {!archived && (
          <Link className="button button--quiet" to="/studio">
            工作室資料
          </Link>
        )}
        {!archived && (
          <Link className="button button--quiet" to="/crews">
            師傅通訊錄
          </Link>
        )}
        {!archived && (
          <Link className="button button--quiet" to="/intakes">
            洽談中的客人
          </Link>
        )}
        {!archived && (
          <Link className="button button--quiet" to="/feedback">
            業主回饋
          </Link>
        )}
        <button type="button" className="button button--quiet" onClick={handleLogout}>
          登出
        </button>
      </div>
      <AppNav />
    </main>
  )
}

export default CaseListPage
