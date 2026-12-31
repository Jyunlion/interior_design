import { Suspense, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import type { CrewIssue } from '../../api/types.ts'
import { answerOrder, issuePhotoAlt, needsFollowUp, waitsForFix } from '../../lib/crewIssues.ts'
import { bringIntoView, revealWhenSettled } from '../../lib/reveal.ts'
import ErrorText from '../ErrorText.tsx'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import '../../styles/site-issue.css'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { casePageApi } from '../../api/casePage.ts'
import { photoUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { crewIssuesAnchor } from '../../lib/casePlaces.ts'

const CrewIssueItem = lazyPage(() => import('./CrewIssueItem.tsx'))
const PhotoViewer = lazyPage(() => import('../present/PhotoViewer.tsx'))

type Props = { caseId: number; caseName: string; visitsAsOf?: string; onFixChanged?: () => void; onChanged?: () => void; onTodosAdded?: () => void }

function CaseCrewIssues({ caseId, caseName, visitsAsOf = '', onFixChanged, onChanged, onTodosAdded }: Props) {
  const [issues, setIssues] = useState<CrewIssue[]>([])
  const [handledHere, setHandledHere] = useState<Record<number, number>>({})
  const [shownId, setShownId] = useState(0)
  const [error, setError] = useState('')
  const { hash, key } = useLocation()
  const visit = `${key}${hash}`
  const linked = hash === `#${crewIssuesAnchor}`
  const section = useRef<HTMLElement>(null)
  const viewing = usePhotoViewing()

  const { changed } = useFreshLoad(
    `${caseId}${visitsAsOf}`,
    () => casePageApi.listCrewIssues(caseId),
    (listed) => setIssues(Array.isArray(listed) ? listed : []),
    (failure) => setError(errorMessage(failure)),
  )

  const shown = issues.length > 0
  useEffect(() => {
    if (shown && linked && section.current) {
      return revealWhenSettled(section.current)
    }
  }, [shown, linked, visit])

  const show = useGuardedClose(section, (id: number) => {
    setShownId(id)
    if (section.current) {
      bringIntoView(section.current, 'start', 'auto')
    }
  })

  function goOn(id: number) {
    show(id)
    section.current?.focus({ preventScroll: true })
  }

  if (!shown) {
    return <ErrorText message={error} />
  }

  function updated(issue: CrewIssue) {
    const before = issues.find((listed) => listed.id === issue.id) ?? issue
    setIssues((current) => current.map((listed) => (listed.id === issue.id ? issue : listed)))
    changed()
    setHandledHere((current) => ({ [issue.id]: answerOrder(before), ...current }))
    setShownId(issue.id)
    if (issue.fix?.state !== before.fix?.state) {
      onFixChanged?.()
    }
    onChanged?.()
  }

  const rank = (issue: CrewIssue) => handledHere[issue.id] ?? answerOrder(issue)
  const isCurrent = (issue: CrewIssue) => needsFollowUp(issue) || issue.id in handledHere
  const awaited = issues.filter(waitsForFix).length
  const unanswered = issues.filter(needsFollowUp).length - awaited
  const counts = [unanswered > 0 && `${unanswered} 件待處理`, awaited > 0 && `${awaited} 件等師傅回來改`].filter(Boolean).join('・')
  const current = issues.filter(isCurrent).sort((a, b) => rank(a) - rank(b))
  const past = issues.filter((issue) => !isCurrent(issue))
  const issue = current.find(({ id }) => id === shownId) ?? current.find(needsFollowUp)
  const place = current.findIndex(({ id }) => id === issue?.id)
  const next = [...current.slice(place + 1), ...current.slice(0, Math.max(place, 0))].find(needsFollowUp)
  const photos = issue ? issue.photoIds.map((id, index) => viewerPhoto(id, `${issuePhotoAlt} ${index + 1}`, [issue.trade, issue.reporter].filter(Boolean).join('・'), issue.description)) : []
  const viewed = photos.findIndex(({ item }) => item.photoId === viewing.viewed)
  return (
    <section ref={section} id={crewIssuesAnchor} tabIndex={-1} className="site-issues stack" aria-label="師傅回報的現場問題">
      <div className="row">
        <h3 className="section-title">
          現場問題{counts && <span className="muted">（{counts}）</span>}
        </h3>
        {current.length > 1 && (
          <div className="site-issues__turn" role="group" aria-label="換一件問題">
            <button type="button" aria-label="上一件問題" disabled={place === 0} onClick={() => show(current[place - 1].id)}>
              ‹
            </button>
            <span>
              {place + 1}／{current.length}
            </span>
            <button type="button" aria-label="下一件問題" disabled={place === current.length - 1} onClick={() => show(current[place + 1].id)}>
              ›
            </button>
          </div>
        )}
      </div>
      <Suspense fallback={<p className="muted">載入中…</p>}>
        {issue && (
          <ul className="group">
            <CrewIssueItem key={issue.id} issue={issue} caseName={caseName} onUpdated={updated} onTodosAdded={onTodosAdded} onNext={next && (() => goOn(next.id))} onView={viewing.open} />
          </ul>
        )}
        {past.length > 0 && (
          <details>
            <summary className="muted">已處理 {past.length} 件</summary>
            <ul className="group">
              {past.map((handled) => (
                <CrewIssueItem key={handled.id} past issue={handled} caseName={caseName} onUpdated={updated} onTodosAdded={onTodosAdded} />
              ))}
            </ul>
          </details>
        )}
      </Suspense>
      {viewed >= 0 && (
        <Suspense>
          <PhotoViewer photos={photos} start={viewed} photoSrc={photoUrl} onClose={viewing.close} />
        </Suspense>
      )}
    </section>
  )
}

export default CaseCrewIssues
