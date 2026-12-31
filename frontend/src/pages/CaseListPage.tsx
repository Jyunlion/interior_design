import { Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import type { Case } from '../api/types.ts'
import CaseCover from '../components/CaseCover.tsx'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import JumpToCases from '../components/JumpToCases.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PlanTile from '../components/PlanTile.tsx'
import StageBadge from '../components/StageBadge.tsx'
import BackupReminder from '../components/BackupReminder.tsx'
import BackupWarning from '../components/BackupWarning.tsx'
import { autoBackupWarningText } from '../lib/backup.ts'
import StudioSetupCard from '../components/StudioSetupCard.tsx'
import TodayTasks from '../components/TodayTasks.tsx'
import RecentActivity from '../components/RecentActivity.tsx'
import TapeMeasure from '../components/TapeMeasure.tsx'
import TodayAgenda from '../components/TodayAgenda.tsx'
import { lastVisitDay, nextVisit } from '../lib/todayAgenda.ts'
import { useFirstDay } from '../lib/useFirstDay.ts'
import { caseCardPath, caseStage, caseStages, matchesQuery, wholeCase, type CaseStage } from '../lib/attention.ts'
import { todayInTaipei } from '../lib/format.ts'
import { caseCounts, type CaseCounts } from '../lib/homeTasks.ts'
import { answeredIntakeIds } from '../lib/leads.ts'
import { lazyPage } from '../lib/lazyPage.ts'
import { realCases } from '../lib/realCases.ts'
import { recentReplies, splitListed } from '../lib/recentActivity.ts'
import { endRound } from '../lib/taskRound.ts'
import { useActivity } from '../lib/useActivity.ts'
import { useHomeTasks } from '../lib/useHomeTasks.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import { useWhenRecorded } from '../lib/recorded.ts'
import '../styles/home-desk.css'
import { errorMessage } from '../api/request.ts'
import { materialOrdersPagePath } from '../lib/casePlaces.ts'
import { netReceived } from '../lib/refundText.ts'

const WhereFinishedCases = lazyPage(() => import('../components/WhereFinishedCases.tsx'))
const FirstDayGuide = lazyPage(() => import('../components/FirstDayGuide.tsx'))
const SampleCaseButton = lazyPage(() => import('../components/SampleCaseButton.tsx'))
const TomorrowReminders = lazyPage(() => import('../components/TomorrowReminders.tsx'))
const LeadsEntry = lazyPage(() => import('../components/LeadsEntry.tsx'))

function CaseCard({ c, counts: { urgent, waiting, later } }: { c: Case; counts: CaseCounts }) {
  return (
    <li>
      <Link className="case-card" to={caseCardPath(c)} state={wholeCase}>
        <span className="case-card__top">
          <CaseCover lazy photoId={c.coverPhotoId} size={56}>
            <PlanTile of={c} />
          </CaseCover>
          <span className="group__main case-card__who">
            <span className="case-card__title">
              <span className="group__title">{c.name}</span>
              <StageBadge of={c} />
            </span>
            <span className="muted case-card__where">{[c.clientName, c.address].filter(Boolean).join('，')}</span>
          </span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </span>
        {c.summary.contractTotal > 0 ? (
          <TapeMeasure label="已收" total={c.summary.contractTotal} filled={netReceived(c.summary)} />
        ) : (
          <span className="hint">還沒有業主確認的報價</span>
        )}
        {!c.sample && urgent + waiting + later > 0 && (
          <span className="case-card__flags">
            {urgent > 0 && <span className="badge">先處理 {urgent} 項</span>}
            {waiting > 0 && <span className="badge">等業主 {waiting} 件</span>}
            {later > 0 && <span className="badge">其他 {later} 種提醒</span>}
          </span>
        )}
      </Link>
    </li>
  )
}

const noCases: Case[] = []

function CaseListPage() {
  const [cases, setCases] = useState<Case[] | null>(null)
  const [query, setQuery] = useState('')
  const [stage, setStage] = useState<CaseStage | 'all'>('all')
  const [setupShown, setSetupShown] = useState(false)
  const [error, setError] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const [casesHeading, setCasesHeading] = useState<HTMLElement | null>(null)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const archived = searchParams.get('archived') === 'true'
  const listed = cases ?? noCases
  const real = useMemo(() => cases && realCases(cases), [cases])
  const own = real ?? noCases
  const tasks = useHomeTasks(own, !archived)

  const { load, changed } = useFreshLoad(String(archived), () => api.listCases(archived), setCases, (failure) => setError(errorMessage(failure)))

  useWhenRecorded(null, load)
  useEffect(endRound, [])

  async function handleLogout() {
    try {
      await api.logout()
      navigate('/login')
    } catch (failure) {
      setLogoutError(`還沒登出。${errorMessage(failure)}`)
    }
  }

  function markReminded(caseId: number) {
    setCases((current) =>
      (current ?? []).map((c) => (c.id === caseId ? { ...c, summary: { ...c.summary, clientRemindsDue: Math.max((c.summary.clientRemindsDue ?? 0) - 1, 0) } } : c)),
    )
    changed()
  }

  const openArchive = () => setSearchParams({ archived: 'true' })
  const showHomeWidgets = !archived
  const today = todayInTaipei()
  const urgentFirst = (c: Case) => (c.sample ? 2 : caseCounts(c, today).urgent > 0 ? 0 : 1)
  const visible = listed.filter((c) => matchesQuery(c, query) && (archived || stage === 'all' || caseStage(c) === stage)).sort((a, b) => (archived ? 0 : urgentFirst(a) - urgentFirst(b)))
  const backup = useLoaded(showHomeWidgets ? 'backup' : null, api.backupStatus).value
  const backupWarning = backup ? autoBackupWarningText(backup) : ''
  const notices = [setupShown && '填工作室資料', backupWarning !== '' && '備份資料'].filter((name) => name !== false)
  const waitingIntakes = useMemo(() => answeredIntakeIds(tasks.leads ?? []), [tasks.leads])
  const activity = useActivity(showHomeWidgets)
  const replies = useMemo(() => splitListed(activity, own, waitingIntakes), [activity, own, waitingIntakes])
  const visits = useLoaded(showHomeWidgets ? today : null, () => api.listAppointments(today, lastVisitDay(today)))
  const firstDay = useFirstDay(real, showHomeWidgets)
  const noLeadsWhileWorking = own.length > 0 && tasks.leads?.length === 0
  const leadsEntry = showHomeWidgets && cases && (
    <Suspense fallback={<div className="home-fold home-entry" />}>
      <LeadsEntry leads={tasks.leads} failed={tasks.leadsFailed} today={today} nextShown={nextVisit(visits.value ?? [], today)} />
    </Suspense>
  )

  return (
    <main className={`page page--with-bar${cases?.length === 0 ? '' : showHomeWidgets ? ' page--wide desk' : ' page--wide'}`}>
      <PageHeader title={archived ? '已封存案件' : '案件'} backTo={archived ? '/' : undefined} actions={showHomeWidgets && <JumpToCases heading={casesHeading} count={own.length} />} />
      <ErrorText message={error} />
      {real?.length === 0 && (archived || firstDay === null) && (
        <p className="empty">{archived ? '沒有已封存的案件。' : '還沒有案件，先新增一個吧。'}</p>
      )}
      {real?.length === 0 && !archived && firstDay === null && (
        <>
          <Link className="button button--primary button--block" to="/cases/new">
            新增案件
          </Link>
          <Suspense>
            <SampleCaseButton />
          </Suspense>
        </>
      )}
      <div className="desk__side home-now">
        {firstDay && (
          <Suspense>
            <FirstDayGuide studio={firstDay.studio} cases={own} sampleListed={(cases ?? []).some((c) => c.sample)} />
          </Suspense>
        )}
        {showHomeWidgets && cases && <TodayAgenda cases={own} visits={visits} />}
        {showHomeWidgets && (
          <TodayTasks cases={own} list={tasks} notices={notices} onReminded={markReminded} replies={{ waiting: replies.waiting, since: activity.since }}>
            {firstDay === null && <StudioSetupCard onShown={setSetupShown} />}
            {backupWarning && <BackupWarning text={backupWarning} />}
          </TodayTasks>
        )}
        {!noLeadsWhileWorking && leadsEntry}
        {showHomeWidgets && (
          <Suspense>
            <TomorrowReminders />
          </Suspense>
        )}
        {showHomeWidgets && <RecentActivity activities={recentReplies(replies)} />}
      </div>
      <div className="desk__main home-cases">
        {showHomeWidgets && own.length > 0 && (
          <div className="all-cases__head">
            <h2 ref={setCasesHeading} tabIndex={-1} className="section-title">
              所有案件 <span className="muted">{realCases(visible).length} 案</span>
            </h2>
            <Link className="all-cases__new" to="/cases/new">
              ＋ 新增案件
            </Link>
          </div>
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
            {!archived && (stage === 'designing' || stage === 'quoting') && (
              <Link className="button button--quiet" to="/design-board">
                排在一起看，誰會拖到開工 ›
              </Link>
            )}
          </>
        )}
        {cases && cases.length > 0 && visible.length === 0 &&
          (stage === 'done' && !query.trim() ? (
            <Suspense>
              <WhereFinishedCases onOpen={openArchive} />
            </Suspense>
          ) : (
            <p className="empty">{query.trim() ? `找不到符合「${query.trim()}」的案件。` : '這個階段沒有案件。'}</p>
          ))}
        {query.trim() && (
          <Link className="button button--quiet" to={`/search?q=${encodeURIComponent(query.trim())}`}>
            在日誌、變更單、待辦等所有紀錄搜尋「{query.trim()}」
          </Link>
        )}
        {visible.length > 0 && (
          <section className="stack" aria-label="案件清單">
            <ul className="group case-grid">
              {visible.map((c) => (
                <CaseCard key={c.id} c={c} counts={caseCounts(c, today)} />
              ))}
            </ul>
          </section>
        )}
        {noLeadsWhileWorking && leadsEntry}
        <BackupReminder status={showHomeWidgets ? backup : null} />
        <div className={`button-row button-row--links home-links${cases === null && !error ? ' home-links--waiting' : ''}`}>
          {!archived && (
            <button type="button" className="button button--quiet" onClick={openArchive}>
              已封存案件
            </button>
          )}
          {!archived && (
            <Link className="button button--quiet" to="/studio">
              工作室資料
            </Link>
          )}
          {!archived && (
            <Link className="button button--quiet" to={materialOrdersPagePath}>
              還沒到場的料
            </Link>
          )}
          {!archived && (
            <Link className="button button--quiet" to="/crews">
              師傅通訊錄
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
        <ErrorText message={logoutError} reveal />
      </div>
      <AppNav />
    </main>
  )
}

export default CaseListPage
