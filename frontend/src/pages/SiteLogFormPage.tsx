import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CrewAssignment } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PhotoUploader from '../components/PhotoUploader.tsx'
import { readSiteLogDraft } from '../lib/drafts.ts'
import { todayInTaipei } from '../lib/format.ts'
import { addTradeLine, crewLabel, crewsOnDay } from '../lib/schedule.ts'

function SiteLogFormPage() {
  const caseId = Number(useParams().caseId)
  const navigate = useNavigate()
  const location = useLocation()
  const [draft] = useState(() => readSiteLogDraft(location.state))
  const [logDate, setLogDate] = useState(draft?.logDate ?? todayInTaipei())
  const [summary, setSummary] = useState(draft?.summary ?? '')
  const [concealedWork, setConcealedWork] = useState(false)
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [schedule, setSchedule] = useState<CrewAssignment[]>([])

  useEffect(() => {
    api
      .listCaseSchedule(caseId)
      .then(setSchedule)
      .catch(() => setSchedule([]))
  }, [caseId])

  const crews = crewsOnDay(schedule, logDate)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (concealedWork && photoIds.length === 0) {
      setError('隱蔽工程請至少上傳一張照片')
      return
    }
    setBusy(true)
    try {
      const input = { logDate, summary, concealedWork, photoIds }
      if (draft) {
        await api.saveDigestAsSiteLog(draft.digestId, input)
      } else {
        await api.createSiteLog(caseId, input)
      }
      navigate(`/cases/${caseId}?tab=logs`, { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="寫施工日誌" backTo={draft ? `/cases/${caseId}/line` : `/cases/${caseId}?tab=logs`} />
      {draft && <p className="notice">已帶入 LINE 對話整理的內容，可以修改或補上照片後儲存。</p>}
      <form className="stack" onSubmit={handleSubmit}>
        <label className="field">
          <span>日期</span>
          <input className="input" type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
        </label>
        {crews.length > 0 && (
          <div className="stack">
            <span className="hint">排程上這天進場的工班，點一下加到內容：</span>
            <div className="chip-row">
              {crews.map((crew) => (
                <button key={crew.id} type="button" className="chip-link" onClick={() => setSummary(addTradeLine(summary, crew.trade))}>
                  ＋ {crewLabel(crew)}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="field">
          <span>今日施工內容</span>
          <textarea className="input" rows={4} value={summary} placeholder="例：水電師傅完成廚房配管，明天封板" onChange={(e) => setSummary(e.target.value)} />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={concealedWork} onChange={(e) => setConcealedWork(e.target.checked)} />
          隱蔽工程（水電配管、防水等封板前）
        </label>
        <p className="hint">師傅在 LINE 傳來的照片，存到手機後從這裡加入。隱蔽工程封板後就看不到，一定要留照片。</p>
        <PhotoUploader caseId={caseId} photoIds={photoIds} onChange={setPhotoIds} />
        <ErrorText message={error} />
        <ActionBar>
          <button className="button button--primary" type="submit" disabled={busy}>
            儲存日誌
          </button>
        </ActionBar>
      </form>
    </main>
  )
}

export default SiteLogFormPage
