import { useState } from 'react'
import { useParams } from 'react-router'
import type { WeeklyReport, WeeklyReports } from '../api/types.ts'
import { weeklyReportsApi } from '../api/weeklyReports.ts'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PhotoViewer from '../components/present/PhotoViewer.tsx'
import ShareActions from '../components/ShareActions.tsx'
import WeekStory from '../components/share/WeekStory.tsx'
import PastWeeks from '../components/weekly/PastWeeks.tsx'
import TakeBackWeek from '../components/weekly/TakeBackWeek.tsx'
import WeekEditor from '../components/weekly/WeekEditor.tsx'
import { shareUrl } from '../lib/share.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { usePhotoViewing } from '../lib/usePhotoViewing.ts'
import { useSingleRun } from '../lib/useSingleRun.ts'
import { viewerPhoto } from '../lib/viewerPhoto.ts'
import { justSent, openWeekDesk, type WeekDesk } from '../lib/weekDesk.ts'
import { reportInput } from '../lib/weeklyDraft.ts'
import { weeklyMessage } from '../lib/weeklyReport.ts'
import { openedText, storyPhotoLabel, weekName } from '../lib/weekStory.ts'
import '../styles/proposal-layout.css'
import '../styles/week-story.css'
import '../styles/week-edit.css'
import { casePageApi } from '../api/casePage.ts'
import { photoUrl } from '../api/fileUrls.ts'
import { errorMessage } from '../api/request.ts'

type ViewProps = { desk: WeekDesk; onChange: (desk: WeekDesk) => void }

function WeekView({ desk, onChange }: ViewProps) {
  const { caseData, weekly, todos, progressToken } = desk
  const [writing, setWriting] = useState(() => !caseData.archivedAt && !justSent(weekly))
  const [fresh, setFresh] = useState(false)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const viewing = usePhotoViewing()
  const [latest, ...older] = weekly.sent
  const shown = writing || caseData.archivedAt ? undefined : latest
  const set = (next: WeeklyReports, token = progressToken) => onChange({ ...desk, weekly: next, progressToken: token })

  function attempt(work: () => Promise<void>) {
    return run(async () => {
      try {
        await work()
        setError('')
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
  }

  async function send(report: WeeklyReport) {
    const { token, ...next } = await weeklyReportsApi.send(caseData.id, reportInput(report))
    set(next, token)
    setFresh(true)
    setWriting(false)
    window.scrollTo?.({ top: 0 })
  }

  const takeBack = (id: number) =>
    attempt(async () => {
      const next = await weeklyReportsApi.withdraw(id)
      set(next)
      setWriting((current) => current || !justSent(next))
    })

  const photos = [...weekly.photos.map(({ photoId, takenOn, spot }) => ({ photoId, takenOn, caption: spot })), ...weekly.sent.flatMap((report) => report.photos)]
  const viewed = photos.find(({ photoId }) => photoId === viewing.viewed) ?? { photoId: viewing.viewed, takenOn: weekly.to }

  return (
    <main className={`page page--wide week-page${writing ? ' page--with-bar' : ''}`}>
      <PageHeader title="本週進度" backTo={`/cases/${caseData.id}?tab=logs`} />
      <p className="muted week-page__case">{caseData.name}</p>
      <ErrorText reveal message={error} />
      {writing && <WeekEditor desk={desk} onOpen={viewing.open} onSend={send} />}
      {shown && (
        <div className="week-sent">
          {progressToken ? (
            <ShareActions
              reveal={fresh}
              title={fresh ? `${weekName(shown)}放上進度頁了，傳 LINE 跟業主說` : openedText(shown)}
              link={shareUrl(progressToken)}
              message={weeklyMessage(caseData, shown, todos, shareUrl(progressToken), weekly.to)}
              after={
                <div className="button-row button-row--split">
                  <TakeBackWeek key={shown.id} week={weekName(shown)} label="收回來改" busy={busy} onTakeBack={() => void takeBack(shown.id)} />
                  {!fresh && (
                    <button type="button" className="button button--quiet button--small" onClick={() => setWriting(true)}>
                      寫新的一份
                    </button>
                  )}
                </div>
              }
            />
          ) : (
            <button type="button" className="button button--primary button--block" disabled={busy} onClick={() => void attempt(async () => set(weekly, (await casePageApi.progressLink(caseData.id)).token))}>
              準備進度連結
            </button>
          )}
          <WeekStory report={shown} headingId="sent-week" showAsks photoSrc={photoUrl} onOpen={viewing.open} />
        </div>
      )}
      <PastWeeks reports={shown ? older : weekly.sent} busy={busy} onOpen={viewing.open} onTakeBack={(id) => void takeBack(id)} />
      {!caseData.archivedAt && (
        <label className="checkbox">
          <input
            type="checkbox"
            checked={!weekly.off}
            disabled={busy}
            onChange={(event) => {
              const off = !event.target.checked
              void attempt(async () => set(await weeklyReportsApi.remind(caseData.id, { off })))
            }}
          />
          一週沒傳就提醒我
        </label>
      )}
      {viewing.viewed > 0 && <PhotoViewer photos={[viewerPhoto(viewed.photoId, storyPhotoLabel(viewed), storyPhotoLabel(viewed))]} start={0} photoSrc={photoUrl} onClose={viewing.close} />}
    </main>
  )
}

function WeeklyReportPage() {
  const caseId = Number(useParams().caseId)
  const load = useLoaded(`weekly:${caseId}`, () => openWeekDesk(caseId))
  if (load.missing) {
    return <MissingCasePage title="本週進度" />
  }
  if (!load.value) {
    return (
      <main className="page">
        <PageHeader title="本週進度" backTo={`/cases/${caseId}?tab=logs`} />
        {load.phase === 'failed' ? <LoadRetryNotice text="本週的資料沒載入。" onRetry={load.reload} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }
  return <WeekView key={caseId} desk={load.value} onChange={load.set} />
}

export default WeeklyReportPage
