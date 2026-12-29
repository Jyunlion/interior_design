import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Case } from '../../api/types.ts'
import type { CaseTabTarget } from '../../lib/caseTabs.ts'
import { sendsByItself } from '../../lib/quickDrafts.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import { useUnsavedDrafts } from '../../lib/useUnsavedDrafts.ts'
import ActionBar from '../ActionBar.tsx'
import EmptySketch from '../EmptySketch.tsx'
import SketchTiles, { type SketchTile } from '../SketchTiles.tsx'
import ErrorText from '../ErrorText.tsx'
import SiteDiary from './SiteDiary.tsx'
import SiteTools from './SiteTools.tsx'
import { useConcealedPhotos } from './useConcealedPhotos.ts'
import '../../styles/site-diary.css'
import { casePageApi } from '../../api/casePage.ts'

type Props = { caseData: Case; progressLink: ProgressLink; onShowTab: (tab: CaseTabTarget) => void }

const sampleTiles: SketchTile[] = [
  { fill: 'conic-gradient(from 90deg at 2px 2px, #d6d8d4 25%, #f7f7f3 0) 0 0 / 40px 20px' },
  { fill: 'conic-gradient(from 90deg at 2px 2px, #a5aaa8 25%, #8d9391 0) 0 0 / 30px 30px' },
  { fill: '#b9785b' },
]

function SiteLogsTab({ caseData, progressLink, onShowTab }: Props) {
  const caseId = caseData.id
  const [pendingDigests, setPendingDigests] = useState(0)
  const concealed = useConcealedPhotos(caseId)
  const written = useLoaded(`site-logs:${caseId}`, () => casePageApi.listSiteLogs(caseId))
  const schedule = useLoaded(`schedule:${caseId}`, () => casePageApi.listCaseSchedule(caseId))
  const progress = useLoaded(`progress-link:${caseId}:${progressLink.token}`, async () => (await casePageApi.listCaseAppointments(caseId)).progressToken ?? '')
  const waiting = useUnsavedDrafts().filter((draft) => draft.kind === 'log' && draft.caseId === caseId && sendsByItself(draft)).length
  useWhenRecorded(caseId, written.reload)

  useEffect(() => {
    casePageApi
      .listLineDays(caseId)
      .then((days) => setPendingDigests(days.filter((day) => day.digest?.status === 'draft').length))
      .catch(() => undefined)
  }, [caseId])

  const logs = written.value
  return (
    <section className="stack">
      <SiteTools caseData={caseData} progressLink={progressLink} concealed={concealed} hasPhotos={concealed.length > 0 || (logs ?? []).some((log) => log.photoIds.length > 0)} pendingDigests={pendingDigests} onShowTab={onShowTab} />
      <ErrorText message={written.error} />
      {waiting > 0 && (
        <p className="notice" role="status">
          {waiting} 篇日誌先記在這台裝置，連上網路就自動存
        </p>
      )}
      {written.phase === 'loading' && <p className="muted">載入中…</p>}
      {logs?.length === 0 && <EmptySketch title="還沒有施工日誌"><SketchTiles title="3/12 泥作：浴室壁磚貼到一半" tiles={sampleTiles} /></EmptySketch>}
      {logs && logs.length > 0 && <SiteDiary caseData={caseData} logs={logs} schedule={schedule.value ?? []} progressToken={progress.value} />}
      <ActionBar>
        <Link className="button button--primary" to={`/cases/${caseId}/site-logs/new`}>
          寫今日日誌
        </Link>
      </ActionBar>
    </section>
  )
}

export default SiteLogsTab
