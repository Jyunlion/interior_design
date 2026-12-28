import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { SiteVisit } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import QuickButton from '../components/quick/QuickButton.tsx'
import AddOwnLine from '../components/siteVisit/AddOwnLine.tsx'
import ChooseSite from '../components/siteVisit/ChooseSite.tsx'
import VisitGroupList from '../components/siteVisit/VisitGroupList.tsx'
import { keepRecord } from '../lib/keptRecord.ts'
import { shrinkPhoto } from '../lib/photoResize.ts'
import type { ConcealedDraft, ShotOf } from '../lib/siteVisit.ts'
import { foldedOpen, openLines, stillUncovered, visitGroups, visitLog } from '../lib/siteVisit.ts'
import type { Ticks } from '../lib/siteVisitTicks.ts'
import { useSiteVisit } from '../lib/useSiteVisit.ts'
import { useUnsavedDrafts } from '../lib/useUnsavedDrafts.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/site-visit.css'
import { errorMessage } from '../api/request.ts'
import { formatDay } from '../lib/dateText.ts'

const title = '到場清單'

type Props = { caseId: number; visit: SiteVisit; ticks: Ticks; onTick: (key: string, done: boolean) => void }

function VisitList({ caseId, visit, ticks, onTick }: Props) {
  const navigate = useNavigate()
  const drafts = useUnsavedDrafts()
  const wide = useWideScreen()
  const [onlyOpen, setOnlyOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const of = { id: caseId, name: visit.caseName }
  const sources = { caseId, visit, ticks, drafts }
  const groups = visitGroups(sources)
  const left = openLines(groups).length
  const folded = foldedOpen(groups)
  const uncovered = stillUncovered(sources)

  async function takePhoto(shot: ShotOf, name: string, photo: File) {
    setError('')
    try {
      const record = await keepRecord('concealed', of, { ...shot, name, photoIds: [] } satisfies ConcealedDraft, [await shrinkPhoto(photo)])
      await record.finish()
    } catch (failure) {
      setError(`${name}的照片沒有存到：${errorMessage(failure)}`)
    }
  }

  function writeLog() {
    void navigate(`/cases/${caseId}/site-logs/new`, { state: { siteVisit: visitLog(sources) } })
  }

  function showOpen(only: boolean) {
    setOnlyOpen(only)
    window.scrollTo(0, 0)
  }

  return (
    <>
      <p className="visit-place">
        <strong>{visit.caseName}</strong>
        <span>{formatDay(visit.day)}</span>
      </p>
      {onlyOpen && (
        <p className="visit-left" role="status">
          {left > 0 ? `離開前還差 ${left} 件` : folded > 0 ? `列出來的都做完了，收起來的還有 ${folded} 項` : '都做完了，可以走了'}
        </p>
      )}
      <ErrorText message={error} reveal />
      {groups.length === 0 && <p className="empty">今天這裡沒有要看的。排好工班、拍照清單或待辦，就會自動列在這裡。</p>}
      {groups.map((group) => (
        <VisitGroupList key={group.kind} group={group} onlyOpen={onlyOpen} onTick={onTick} onPhoto={(shot, name, photo) => void takePhoto(shot, name, photo)} />
      ))}
      <AddOwnLine of={of} today={visit.day} />
      {visit.spots.length === 0 && visit.crews.length > 0 && (
        <Link className="visit-walk" to={`/cases/${caseId}/spots/new`}>
          選一個角度每次都拍，完工就有前後對照 ›
        </Link>
      )}
      <Link className="visit-walk" to={`/cases/${caseId}/walk`}>
        看到新的缺失，走一圈邊拍邊記 ›
      </Link>
      <ActionBar
        notice={
          asking &&
          uncovered && (
            <div className="notice notice--warning visit-ask" role="alert">
              <p>
                {uncovered.names.join('、')}還沒拍，{uncovered.by}就蓋住了。
              </p>
              <div className="button-row button-row--split">
                <button type="button" className="button button--secondary" onClick={writeLog}>
                  照樣寫日誌
                </button>
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => {
                    setAsking(false)
                    showOpen(true)
                  }}
                >
                  先去拍
                </button>
              </div>
            </div>
          )
        }
      >
        {(left > 0 || onlyOpen) && (
          <button type="button" className="button button--secondary" onClick={() => showOpen(!onlyOpen)}>
            {onlyOpen ? '看全部' : `還差 ${left} 件`}
          </button>
        )}
        <button type="button" className="button button--primary" onClick={() => (uncovered && !asking ? setAsking(true) : writeLog())}>
          寫進日誌
        </button>
        {!wide && <QuickButton pageCase={of} />}
      </ActionBar>
    </>
  )
}

function CaseSiteVisit({ caseId }: { caseId: number }) {
  const { visit, ticks, tick, phase, missing, error, reload } = useSiteVisit(caseId)
  if (missing) {
    return <MissingCasePage title={title} />
  }
  return (
    <main className="page page--with-bar visit-page">
      <PageHeader title={title} backTo={`/cases/${caseId}?tab=logs`} />
      {!visit && phase === 'loading' && <p className="muted">載入中…</p>}
      {!visit && phase === 'failed' && <LoadRetryNotice text={`清單讀不到：${error}`} onRetry={reload} />}
      {visit?.archived && <p className="empty">這案已經封存，不用再到場。</p>}
      {visit && !visit.archived && <VisitList caseId={caseId} visit={visit} ticks={ticks} onTick={tick} />}
    </main>
  )
}

function SiteVisitPage() {
  const { caseId } = useParams()
  return caseId === undefined ? <ChooseSite title={title} /> : <CaseSiteVisit key={caseId} caseId={Number(caseId)} />
}

export default SiteVisitPage
