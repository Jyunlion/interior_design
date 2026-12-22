import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CrewAssignment, SiteLog, SiteLogInput, StopReason, WorkCalendar } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PhotoUploader from '../components/PhotoUploader.tsx'
import PhrasePicker from '../components/PhrasePicker.tsx'
import { readSiteLogDraft } from '../lib/drafts.ts'
import { formatShortDateTime, todayInTaipei } from '../lib/format.ts'
import { clearLocalSiteLog, loadLocalSiteLog, saveLocalSiteLog } from '../lib/localDrafts.ts'
import { clearPendingPhotos } from '../lib/pendingPhotos.ts'
import { appendPhrase } from '../lib/phrases.ts'
import { laborReportsOn, laborReportsText, stopReasonChoices } from '../lib/stopDays.ts'
import { addCrewReport, addTradeLine, appendLines, crewLabel, crewPrefillLines, crewReportsOn, crewsOnDay, crewsWithConcealedPhotos, concealedPhotoIds, concealedPhotosLine } from '../lib/schedule.ts'
import { siteLogAnchor } from '../lib/siteLogs.ts'
import { offReason } from '../lib/workCalendar.ts'

function SiteLogFormPage() {
  const params = useParams()
  const caseId = Number(params.caseId)
  const logId = params.logId ? Number(params.logId) : null
  const navigate = useNavigate()
  const location = useLocation()
  const [draft] = useState(() => readSiteLogDraft(location.state))
  const keepsLocalDraft = logId === null && draft === null
  const [restored, setRestored] = useState(() => (keepsLocalDraft ? loadLocalSiteLog(caseId) : null))
  const [logDate, setLogDate] = useState(draft?.logDate ?? restored?.logDate ?? todayInTaipei())
  const [summary, setSummary] = useState(draft?.summary ?? restored?.summary ?? '')
  const [concealedWork, setConcealedWork] = useState(restored?.concealedWork ?? false)
  const [photoIds, setPhotoIds] = useState<number[]>(restored?.photoIds ?? [])
  const [stopReason, setStopReason] = useState<StopReason | ''>(restored?.stopReason ?? '')
  const [stopped, setStopped] = useState(Boolean(restored?.stopReason))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [uploaderRound, setUploaderRound] = useState(0)
  const [schedule, setSchedule] = useState<CrewAssignment[]>([])
  const [workCalendar, setWorkCalendar] = useState<WorkCalendar>()
  const [loading, setLoading] = useState(logId !== null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const backTo = `/cases/${caseId}?tab=logs`
  const photoScope = keepsLocalDraft ? `siteLog:${caseId}` : undefined

  useEffect(() => {
    api
      .listCaseSchedule(caseId)
      .then(setSchedule)
      .catch(() => setSchedule([]))
  }, [caseId])

  useEffect(() => {
    api
      .getCase(caseId)
      .then((found) => setWorkCalendar(found.workCalendar))
      .catch(() => setWorkCalendar(undefined))
  }, [caseId])

  useEffect(() => {
    if (logId === null) {
      return
    }
    api
      .listSiteLogs(caseId)
      .then((logs) => {
        const log = logs.find((candidate) => candidate.id === logId)
        if (!log) {
          setError('找不到這篇日誌，可能已經刪除')
          return
        }
        setLogDate(log.logDate)
        setSummary(log.summary)
        setConcealedWork(log.concealedWork)
        setPhotoIds(log.photoIds)
        setStopReason(log.stopReason ?? '')
        setStopped(Boolean(log.stopReason))
        setLoading(false)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId, logId])

  useEffect(() => {
    if (keepsLocalDraft) {
      saveLocalSiteLog(caseId, { logDate, summary, concealedWork, photoIds, stopReason: stopped ? stopReason : '' })
    }
  }, [keepsLocalDraft, caseId, logDate, summary, concealedWork, photoIds, stopped, stopReason])

  function discardRestored() {
    clearLocalSiteLog(caseId)
    setRestored(null)
    setLogDate(todayInTaipei())
    setSummary('')
    setConcealedWork(false)
    setPhotoIds([])
    setStopped(false)
    setStopReason('')
    void clearPendingPhotos(`siteLog:${caseId}`).then(() => setUploaderRound((round) => round + 1))
  }

  const crews = crewsOnDay(schedule, logDate)
  const reports = crewReportsOn(schedule, logDate)
  const concealedCrews = crewsWithConcealedPhotos(schedule, logDate)
  const prefillLines = crewPrefillLines(schedule, logDate)
  const dayOffReason = offReason(workCalendar, logDate)
  const laborReports = stopped ? laborReportsOn(schedule, logDate) : []

  function bringConcealedPhotos(crew: CrewAssignment) {
    setSummary((current) => appendLines(current, [concealedPhotosLine(crew)]))
    setPhotoIds((current) => [...current, ...concealedPhotoIds(crew).filter((id) => !current.includes(id))])
    setConcealedWork(true)
  }

  function saveLog(input: SiteLogInput): Promise<SiteLog> {
    if (logId !== null) {
      return api.updateSiteLog(logId, input)
    }
    return draft ? api.saveDigestAsSiteLog(draft.digestId, input) : api.createSiteLog(caseId, input)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (concealedWork && photoIds.length === 0) {
      setError('隱蔽工程請至少上傳一張照片')
      return
    }
    if (stopped && !stopReason) {
      setError('請選停工原因')
      return
    }
    setBusy(true)
    try {
      const input: SiteLogInput = { logDate, summary, concealedWork, photoIds, stopReason: stopped ? stopReason : '' }
      const saved = await saveLog(input)
      if (keepsLocalDraft) {
        clearLocalSiteLog(caseId)
        void clearPendingPhotos(`siteLog:${caseId}`)
      }
      navigate(`${backTo}#${siteLogAnchor(saved.id)}`, { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (logId === null) {
      return
    }
    setBusy(true)
    try {
      await api.deleteSiteLog(logId)
      navigate(backTo, { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title={logId !== null ? '編輯施工日誌' : '寫施工日誌'} backTo={draft && logId === null ? `/cases/${caseId}/line` : backTo} />
      {logId !== null && loading && <ErrorText message={error} />}
      {draft && logId === null && <p className="notice">已帶入 LINE 對話整理的內容。</p>}
      {restored && (
        <div className="notice notice--action">
          <span>已還原 {formatShortDateTime(restored.savedAt)} 還沒儲存的內容。</span>
          <button type="button" className="button button--secondary button--small" onClick={discardRestored}>
            清空重寫
          </button>
        </div>
      )}
      {!loading && (
        <form className="stack" onSubmit={handleSubmit}>
          <label className="field">
            <span>日期</span>
            <input className="input" type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={stopped}
              onChange={(e) => {
                setStopped(e.target.checked)
                setError('')
              }}
            />
            今天停工
          </label>
          {stopped && (
            <div className="stack">
              <span className="hint">停工原因（業主進度連結看得到）</span>
              <div className="chip-row" role="group" aria-label="停工原因">
                {stopReasonChoices.map((choice) => (
                  <button
                    key={choice.reason}
                    type="button"
                    className={`chip-link${stopReason === choice.reason ? ' chip-link--active' : ''}`}
                    aria-pressed={stopReason === choice.reason}
                    onClick={() => {
                      setStopReason(choice.reason)
                      setError('')
                    }}
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
              {laborReports.length > 0 && (
                <p className="notice notice--warning" role="status">
                  這天師傅回報出工：{laborReportsText(laborReports)}，確定要記停工？（仍可儲存）
                </p>
              )}
            </div>
          )}
          {(dayOffReason || prefillLines.length > 0) && (
            <div className="stack">
              {dayOffReason ? (
                <p className="hint" role="status">
                  今天是不施工日（{dayOffReason}）
                </p>
              ) : (
                <button type="button" className="button button--secondary button--block" onClick={() => setSummary(appendLines(summary, prefillLines))}>
                  帶入今天在場的工班
                </button>
              )}
            </div>
          )}
          {crews.length > 0 && (
            <div className="stack">
              <span className="hint">這天進場的工班</span>
              <div className="chip-row">
                {crews.map((crew) => (
                  <button key={crew.id} type="button" className="chip-link" onClick={() => setSummary(addTradeLine(summary, crew.trade))}>
                    ＋ {crewLabel(crew)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {reports.length > 0 && (
            <div className="stack">
              <span className="hint">師傅這天的完工回報（業主進度連結看得到）</span>
              <div className="chip-row">
                {reports.map((report) => (
                  <button
                    key={report.id}
                    type="button"
                    className="chip-link"
                    onClick={() => {
                      setSummary(addCrewReport(summary, report))
                      setPhotoIds((current) => [...current, ...report.photoIds.filter((id) => !current.includes(id))])
                    }}
                  >
                    ＋ {crewLabel(report)}完工{report.photoIds.length > 0 && `・${report.photoIds.length} 張照片`}
                  </button>
                ))}
              </div>
            </div>
          )}
          {concealedCrews.length > 0 && (
            <div className="stack">
              <span className="hint">封起來前拍的照片（帶入後，業主進度連結看得到）</span>
              <div className="chip-row">
                {concealedCrews.map((crew) => (
                  <button key={crew.id} type="button" className="chip-link" onClick={() => bringConcealedPhotos(crew)}>
                    ＋ {crewLabel(crew)}隱蔽工程・{concealedPhotoIds(crew).length} 張照片
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="field">
            <span>今日施工內容</span>
            <textarea
              className="input"
              rows={4}
              value={summary}
              placeholder={stopped ? '可不填，會存成「今日停工（原因）」' : '例：水電師傅完成廚房配管，明天封板'}
              onChange={(e) => setSummary(e.target.value)}
            />
          </label>
          <PhrasePicker preferredTrades={crews.map((crew) => crew.trade)} onPick={(phrase) => setSummary((current) => appendPhrase(current, phrase))} />
          <label className="checkbox">
            <input type="checkbox" checked={concealedWork} onChange={(e) => setConcealedWork(e.target.checked)} />
            隱蔽工程（水電配管、防水等封板前）
          </label>
          <p className="hint">隱蔽工程封板後就看不到，一定要留照片。</p>
          <PhotoUploader key={uploaderRound} caseId={caseId} photoIds={photoIds} onChange={setPhotoIds} onPendingChange={setPhotosPending} persistKey={photoScope} />
          <ErrorText message={error} reveal />
          {logId !== null &&
            (confirmingDelete ? (
              <div className="stack">
                <p className="hint">刪除後業主進度連結也看不到這篇和它的照片。</p>
                <div className="button-row button-row--split">
                  <button type="button" className="button button--secondary" onClick={() => setConfirmingDelete(false)}>
                    取消
                  </button>
                  <button type="button" className="button button--danger" disabled={busy} onClick={handleDelete}>
                    確定刪除
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="button button--danger-text button--block" onClick={() => setConfirmingDelete(true)}>
                刪除這篇日誌
              </button>
            ))}
          <ActionBar>
            <button className="button button--primary" type="submit" disabled={busy || photosPending > 0}>
              儲存日誌
            </button>
          </ActionBar>
        </form>
      )}
    </main>
  )
}

export default SiteLogFormPage
