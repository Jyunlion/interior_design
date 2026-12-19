import { useEffect, useState } from 'react'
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
import CaseRemindButton from '../components/CaseRemindButton.tsx'
import { caseCardPath, caseFlags, caseStage, caseStages, matchesQuery, needsAttention, type CaseStage } from '../lib/attention.ts'
import { focusCounts, focusLabels, type TodayFocus } from '../lib/todayTasks.ts'

function CaseCard({ c, onReminded }: { c: Case; onReminded: (caseId: number) => void }) {
  const flags = caseFlags(c)
  return (
    <li>
      <Link className="case-card" to={caseCardPath(c)}>
        <span className="case-card__top">
          <span className="group__main">
            <span className="group__title">{c.name}</span>
            <span className="muted">{[c.clientName, c.address].filter(Boolean).join('，')}</span>
          </span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </span>
        {c.summary.contractTotal > 0 ? (
          <TapeMeasure total={c.summary.contractTotal} filled={c.summary.paidTotal} />
        ) : (
          <span className="hint">還沒有業主確認的報價</span>
        )}
        {flags.length > 0 && (
          <span className="case-card__flags">
            {flags.map((flag) => (
              <span key={flag.label} className={`badge${flag.tone === 'info' ? '' : ` badge--${flag.tone === 'danger' ? 'overdue' : 'attention'}`}`}>
                {flag.label}
              </span>
            ))}
          </span>
        )}
      </Link>
      {c.summary.clientRemindsDue === 1 && <CaseRemindButton caseData={c} onReminded={onReminded} />}
    </li>
  )
}

function matchesFocus(c: Case, focus: TodayFocus | null): boolean {
  return !focus || focusCounts[focus](c.summary) > 0
}

const focusEmpty: Record<TodayFocus, string> = {
  delayRisk: '目前沒有可能延誤的案件。',
  warrantyCheckin: '目前沒有保固快到期、還沒邀業主檢查的案件。',
  remind: '目前沒有該提醒業主的案件。',
  drawings: '目前沒有等業主確認超過 3 天的圖面。',
  unpaidLabor: '目前沒有還沒記工資的點工。',
  feedback: '目前沒有等回饋的驗收案件。',
  crewClaims: '目前沒有待核對的師傅請款。',
  clientReplies: '目前沒有待看的業主回覆。',
  clientItems: '目前沒有快到期的業主自備品。',
  crewInsurance: '目前沒有意外險快到期的排程師傅。',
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

  useEffect(() => {
    api
      .listCases(archived)
      .then(setCases)
      .catch((failure) => setError(errorMessage(failure)))
  }, [archived])

  async function handleLogout() {
    await api.logout().catch(() => undefined)
    navigate('/login')
  }

  function markReminded(caseId: number) {
    setCases((current) =>
      (current ?? []).map((c) => (c.id === caseId ? { ...c, summary: { ...c.summary, clientRemindsDue: Math.max((c.summary.clientRemindsDue ?? 0) - 1, 0) } } : c)),
    )
  }

  const remindCount = archived ? 0 : (cases ?? []).filter((c) => matchesFocus(c, 'remind')).length
  const showTodayTasks = !archived && !query && stage === 'all'
  const showHomeWidgets = showTodayTasks && !focus
  const visible = (cases ?? []).filter(
    (c) => matchesQuery(c, query) && (stage === 'all' || caseStage(c) === stage) && matchesFocus(c, focus),
  )
  const urgent = archived ? [] : visible.filter(needsAttention)
  const others = visible.filter((c) => !urgent.includes(c))

  return (
    <main className="page page--with-bar">
      <PageHeader title={archived ? '已封存案件' : '案件'} backTo={archived ? '/' : undefined} />
      <ErrorText message={error} />
      {cases?.length === 0 && (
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
      {!archived && (remindCount > 0 || focus) && (
        <div className="chip-row" role="group" aria-label="快速篩選">
          {(remindCount > 0 || focus === 'remind') && (
            <button
              type="button"
              aria-pressed={focus === 'remind'}
              className={`chip-link${focus === 'remind' ? ' chip-link--active' : ''}`}
              onClick={() => setFocus(focus === 'remind' ? null : 'remind')}
            >
              該提醒業主（{remindCount}）
            </button>
          )}
          {focus && focus !== 'remind' && (
            <button type="button" aria-pressed="true" className="chip-link chip-link--active" onClick={() => setFocus(null)}>
              {focusLabels[focus]} ✕
            </button>
          )}
        </div>
      )}
      {showTodayTasks && cases && <TodayTasks cases={cases} focus={focus} onFocus={setFocus} />}
      {!archived && showHomeWidgets && <StudioSetupCard />}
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
          <h2 className="section-title">
            需要處理 <span className="muted">{urgent.length} 案</span>
          </h2>
          <ul className="group">
            {urgent.map((c) => (
              <CaseCard key={c.id} c={c} onReminded={markReminded} />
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
              <CaseCard key={c.id} c={c} onReminded={markReminded} />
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
            新客需求調查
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
