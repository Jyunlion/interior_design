import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { quickApi } from '../api/quick.ts'
import type { CrewAssignment, PhotoCaptions, SiteLogInput, StopReason } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import RestoredDraftNotice from '../components/RestoredDraftNotice.tsx'
import ConcealedFold from '../components/sitelog/ConcealedFold.tsx'
import DayFold from '../components/sitelog/DayFold.tsx'
import LogAudience from '../components/sitelog/LogAudience.tsx'
import LogCrews from '../components/sitelog/LogCrews.tsx'
import LogPhotos from '../components/sitelog/LogPhotos.tsx'
import LogWords from '../components/sitelog/LogWords.tsx'
import { readSiteLogDraft } from '../lib/drafts.ts'
import { formatShortDateTime, todayInTaipei } from '../lib/format.ts'
import { clearLocalSiteLog, loadLocalSiteLog, saveLocalSiteLog } from '../lib/localDrafts.ts'
import { clearPendingPhotos } from '../lib/pendingPhotos.ts'
import { sendLogLater } from '../lib/logLater.ts'
import { isOnline, useOnline } from '../lib/network.ts'
import { joinsLog, logOfDay, photoOnlySummary, writtenCaptions } from '../lib/quickLog.ts'
import { mayWorkLater } from '../lib/quickSend.ts'
import { randomKey } from '../lib/randomKey.ts'
import { laborReportsOn } from '../lib/stopDays.ts'
import { addCrewReport } from '../lib/crewReportLine.ts'
import { appendLines, crewLabel, crewPrefillLines, crewReportsOn, crewsAlreadyThere, concealedPhotoIds, concealedPhotosLine } from '../lib/schedule.ts'
import { siteLogAnchor } from '../lib/siteLogs.ts'
import { readVisitLog } from '../lib/siteVisit.ts'
import { offReason } from '../lib/workCalendar.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { allOf, useLoaded } from '../lib/useLoaded.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import LookupNote from '../components/LookupNote.tsx'
import { casePageApi } from '../api/casePage.ts'
import { siteLogsApi } from '../api/siteLogs.ts'
import { errorMessage } from '../api/request.ts'
import { crewsOnDay } from '../lib/crewsOnDay.ts'

const missingDay = '請選日期'
const missingReason = '請選停工原因'
const alreadySaved = '這篇先前已經存進去了，後來改的內容沒有存。請到那天的日誌按「編輯」再改'

function SiteLogFormPage() {
  const params = useParams()
  const caseId = Number(params.caseId)
  const logId = params.logId ? Number(params.logId) : null
  const navigate = useNavigate()
  const location = useLocation()
  const [draft] = useState(() => readSiteLogDraft(location.state))
  const [fromVisit] = useState(() => (params.logId ? null : readVisitLog(location.state)))
  const keepsLocalDraft = logId === null && draft === null
  const [restored, setRestored] = useState(() => (keepsLocalDraft ? loadLocalSiteLog(caseId) : null))
  const [logDate, setLogDate] = useState(draft?.logDate ?? restored?.logDate ?? todayInTaipei())
  const [summary, setSummary] = useState(() => appendLines(draft?.summary ?? restored?.summary ?? '', fromVisit?.lines ?? []))
  const [concealedWork, setConcealedWork] = useState(restored?.concealedWork ?? false)
  const [onlyMe, setOnlyMe] = useState(restored?.onlyMe ?? false)
  const [photoIds, setPhotoIds] = useState<number[]>(restored?.photoIds ?? [])
  const [stopReason, setStopReason] = useState<StopReason | ''>(restored?.stopReason ?? '')
  const [stopped, setStopped] = useState(Boolean(restored?.stopReason))
  const [crews, setCrews] = useState<string[] | null>(restored?.crews ?? null)
  const [captions, setCaptions] = useState<PhotoCaptions>(restored?.captions ?? {})
  const [recordKey] = useState(randomKey)
  const online = useOnline()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [uploaderRound, setUploaderRound] = useState(0)
  const scheduleInfo = useLoaded(`schedule:${caseId}`, () => casePageApi.listCaseSchedule(caseId))
  const caseInfo = useLoaded(`case:${caseId}`, () => casePageApi.getCase(caseId))
  const written = useLoaded(keepsLocalDraft ? `site-logs:${caseId}` : null, () => casePageApi.listSiteLogs(caseId))
  const concealedShots = useLoaded(`concealed-photos:${caseId}`, () => casePageApi.concealedPhotos(caseId))
  const schedule = scheduleInfo.value ?? []
  const [loading, setLoading] = useState(logId !== null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const typed = [logDate, summary, concealedWork, photoIds, stopped, stopReason, crews, writtenCaptions(captions, photoIds), onlyMe]
  const [opened, setOpened] = useState(typed)
  const backTo = `/cases/${caseId}?tab=logs`
  const photoScope = keepsLocalDraft ? `siteLog:${caseId}` : undefined

  useEffect(() => {
    if (logId === null) {
      return
    }
    casePageApi
      .listSiteLogs(caseId)
      .then((logs) => {
        const log = logs.find((candidate) => candidate.id === logId)
        if (!log) {
          setError('找不到這篇日誌，可能已經刪除')
          return
        }
        setLogDate(log.logDate)
        const words = log.summary === photoOnlySummary && log.photoIds.length > 0 ? '' : log.summary
        setSummary(words)
        setConcealedWork(log.concealedWork)
        setOnlyMe(log.onlyMe ?? false)
        setPhotoIds(log.photoIds)
        setStopReason(log.stopReason ?? '')
        setStopped(Boolean(log.stopReason))
        setCrews(log.crews ?? null)
        setCaptions(log.captions ?? {})
        setOpened([log.logDate, words, log.concealedWork, log.photoIds, Boolean(log.stopReason), log.stopReason ?? '', log.crews ?? null, writtenCaptions(log.captions ?? {}, log.photoIds), log.onlyMe ?? false])
        setLoading(false)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId, logId])

  useEffect(() => {
    if (fromVisit && location.state !== null) {
      void navigate(location.pathname, { replace: true, state: null })
    }
  }, [fromVisit, location, navigate])

  useEffect(() => {
    if (keepsLocalDraft) {
      saveLocalSiteLog(caseId, { logDate, summary, concealedWork, onlyMe, photoIds, stopReason: stopped ? stopReason : '', ...(crews && { crews }), captions })
    }
  }, [keepsLocalDraft, caseId, logDate, summary, concealedWork, onlyMe, photoIds, stopped, stopReason, crews, captions])

  function discardRestored() {
    clearLocalSiteLog(caseId)
    setRestored(null)
    setLogDate(todayInTaipei())
    setSummary('')
    setConcealedWork(false)
    setOnlyMe(false)
    setPhotoIds([])
    setStopped(false)
    setStopReason('')
    setCrews(null)
    setCaptions({})
    void clearPendingPhotos(`siteLog:${caseId}`).then(() => setUploaderRound((round) => round + 1))
  }

  const ownShots = (concealedShots.value ?? []).filter(({ source, crewName, takenOn, photoIds: ids }) => source === 'crew' && crewName === '' && takenOn === logDate && ids.some((id) => !photoIds.includes(id)))
  const today = todayInTaipei()
  const scheduled = crewsOnDay(schedule, logDate)
  const reports = crewReportsOn(schedule, logDate)
  const onSite = crewPrefillLines(schedule, logDate)
  const there = crews ?? (logId === null && !stopped ? crewsAlreadyThere(schedule, logDate, today) : [])
  const sameDayLog = logOfDay(written.value ?? [], logDate, onlyMe)
  const dayOffReason = offReason(caseInfo.value?.workCalendar, logDate)
  const laborReports = stopped ? laborReportsOn(schedule, logDate) : []

  function changeDay(day: string) {
    setLogDate(day)
    if (logId === null) {
      setCrews(null)
    }
  }

  function bringPhotos(ids: number[]) {
    setPhotoIds((current) => [...current, ...ids.filter((id) => !current.includes(id))])
  }

  function bringConcealedPhotos(crew: CrewAssignment) {
    setSummary((current) => appendLines(current, [concealedPhotosLine(crew)]))
    bringPhotos(concealedPhotoIds(crew))
    setConcealedWork(true)
  }

  async function saveLog(input: SiteLogInput): Promise<number> {
    if (logId !== null) {
      return (await siteLogsApi.updateSiteLog(logId, input)).id
    }
    if (draft) {
      return (await siteLogsApi.saveDigestAsSiteLog(draft.digestId, input)).id
    }
    const record = await quickApi.record(caseId, { key: recordKey, siteLog: input, expense: null, todo: null, punchItem: null })
    if (record.changed) {
      throw new Error(alreadySaved)
    }
    return record.id
  }

  async function keepForLater(input: SiteLogInput): Promise<boolean> {
    return keepsLocalDraft && sendLogLater({ target: { id: caseId, name: caseInfo.value?.name ?? '案件' }, key: recordKey, input, photosWaiting: photosPending, photoScope: `siteLog:${caseId}` })
  }

  function refusal(): string {
    if (logDate === '') {
      return missingDay
    }
    if (concealedWork && photoIds.length + photosPending === 0) {
      return '隱蔽工程請至少上傳一張照片'
    }
    if (stopped && !stopReason) {
      return missingReason
    }
    if (photosPending > 0 && isOnline()) {
      return '照片還沒傳完，傳好再儲存'
    }
    return summary.trim() === '' && photoIds.length + photosPending === 0 && !stopped ? `先拍張照，或寫一句${logDate < today ? '那天' : '今天'}做了什麼` : ''
  }

  async function store(onStored?: (path: string) => void): Promise<boolean> {
    const refused = refusal()
    setError(refused)
    if (refused) {
      return false
    }
    const recorded = crews ?? (logId === null && scheduleInfo.value && (logDate >= today || there.length > 0) ? there : null)
    const input: SiteLogInput = {
      logDate,
      summary: summary.trim(),
      concealedWork,
      onlyMe,
      photoIds,
      stopReason: stopped ? stopReason : '',
      ...(recorded && { crews: recorded }),
      captions: writtenCaptions(captions, photoIds),
    }
    const finish = (path: string) => {
      if (keepsLocalDraft) {
        clearLocalSiteLog(caseId)
        void clearPendingPhotos(`siteLog:${caseId}`)
      }
      onStored?.(path)
      return true
    }
    setBusy(true)
    try {
      if (!isOnline() && (await keepForLater(input))) {
        return finish(backTo)
      }
      if (photosPending > 0) {
        setError('照片還沒傳完，等連上網路再儲存')
        return false
      }
      return finish(`${backTo}#${siteLogAnchor(await saveLog(input))}`)
    } catch (failure) {
      if (mayWorkLater(failure) && !(failure instanceof Error && failure.message === alreadySaved) && (await keepForLater(input))) {
        return finish(backTo)
      }
      setError(failure instanceof Error && failure.message === alreadySaved ? alreadySaved : errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const asksBeforeLeaving = !keepsLocalDraft && !loading
  const { form } = useKeepTyping({ value: asksBeforeLeaving ? typed : opened, saved: opened, what: '施工日誌', save: () => store() })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store((path) => leaveQuietly(() => navigate(path, { replace: true })))
  }

  async function handleDelete() {
    if (logId === null) {
      return
    }
    setBusy(true)
    try {
      await siteLogsApi.deleteSiteLog(logId)
      leaveQuietly(() => navigate(backTo, { replace: true }))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (logId === null && caseInfo.missing) {
    return <MissingCasePage title="寫施工日誌" />
  }

  return (
    <main className="page page--with-bar page--wide">
      <PageHeader title={logId !== null ? '編輯施工日誌' : '寫施工日誌'} backTo={draft && logId === null ? `/cases/${caseId}/line` : backTo} />
      {logId !== null && loading && <ErrorText message={error} />}
      {draft && logId === null && <p className="notice">已帶入 LINE 對話整理的內容。</p>}
      {fromVisit && fromVisit.lines.length > 0 && <p className="notice">已帶入到場清單做完的事。{fromVisit.leftOut && '師傅問的和自己的待辦沒有帶進來，業主可能看得到日誌。'}</p>}
      {restored && <RestoredDraftNotice text={`已還原 ${formatShortDateTime(restored.savedAt)} 還沒儲存的內容。`} action="清空重寫" onDiscard={discardRestored} />}
      {!loading && (
        <form ref={form} className="log-form" onSubmit={handleSubmit}>
          <div className="log-form__photos">
            <LogPhotos key={uploaderRound} caseId={caseId} caseName={caseInfo.value?.name} photoIds={photoIds} onChange={setPhotoIds} captions={captions} onCaptions={setCaptions} onPendingChange={setPhotosPending} persistKey={photoScope} />
          </div>
          <div className="log-form__rest">
            <LogWords
              day={logDate}
              today={today}
              summary={summary}
              trades={scheduled.map((crew) => crew.trade)}
              photos={photoIds.length + photosPending}
              placeholder={stopped ? '可不填，會存成「停工（原因）」' : undefined}
              onChange={setSummary}
            />
            <LookupNote need={allOf([scheduleInfo, caseInfo])} loading="正在載入這天進場的工班…" failed="排程沒載入完，看不到這天的工班、完工回報和不施工日；日誌可以照寫。" />
            <LogCrews onSite={onSite} crews={there} onChange={setCrews} />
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
            <div className="log-form__folds">
              <ConcealedFold crews={scheduled} schedule={schedule} day={logDate} concealed={concealedWork} onConcealed={setConcealedWork} onBring={bringConcealedPhotos} ownShots={ownShots} onBringOwn={bringPhotos} />
              <DayFold
                day={logDate}
                today={today}
                writing={logId === null}
                dayOffReason={dayOffReason}
                stopped={stopped}
                stopReason={stopReason}
                laborReports={laborReports}
                missing={error === missingReason || error === missingDay}
                clientReads={!onlyMe}
                onDay={changeDay}
                onStopped={(next) => {
                  setStopped(next)
                  setError('')
                }}
                onStopReason={(reason) => {
                  setStopReason(reason)
                  setError('')
                }}
              />
            </div>
            <LogAudience onlyMe={onlyMe} onChange={setOnlyMe} />
            {sameDayLog && <p className="hint">{joinsLog(sameDayLog, logDate === today)}</p>}
            <ErrorText message={error} reveal />
            {logId !== null &&
              (confirmingDelete ? (
                <div className="stack">
                  <p className="hint">{onlyMe ? '刪除後這篇和它的照片都看不到了。' : '刪除後業主進度連結也看不到這篇和它的照片。'}</p>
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
          </div>
          <ActionBar>
            <button className="button button--primary" type="submit" disabled={busy || (photosPending > 0 && online)}>
              儲存日誌
            </button>
          </ActionBar>
        </form>
      )}
    </main>
  )
}

export default SiteLogFormPage
