import WanInput from '../components/WanInput.tsx'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { intakeApi } from '../api/intakes.ts'
import { caseInput } from '../api/inputs.ts'
import type { Case, CaseInput, InvoiceInfoInput, PermitStage } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import FormFold from '../components/case/FormFold.tsx'
import CaseLifecycle from '../components/case/CaseLifecycle.tsx'
import PeerShareCard from '../components/case/PeerShareCard.tsx'
import WarrantyItemsEditor from '../components/case/WarrantyItemsEditor.tsx'
import WorkCalendarFields from '../components/case/WorkCalendarFields.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import InvoiceInfoFields from '../components/InvoiceInfoFields.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import { safeReturnPath } from '../lib/studioProfile.ts'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import SeenBy from '../components/SeenBy.tsx'
import { askedFormPart, datesNow, invoiceNow, permitNow, siteNow, warrantyNow } from '../lib/caseFormParts.ts'
import { caseDraftFromIntake, meetingText } from '../lib/clientIntakes.ts'
import { autoCaseName, clientInCaseName, districtHome } from '../lib/crewCaseName.ts'
import { firstMeetingPath } from '../lib/agendaPath.ts'
import { formatBudget, parseBudget, wanFromBudget } from '../lib/intakeBudget.ts'
import { emptyInvoiceInfo, invoiceInfoError, normalizeInvoiceInfo, sameInvoiceInfo } from '../lib/invoiceInfo.ts'
import { formatTenths, totalPingTenths } from '../lib/measurements.ts'
import { permitStages } from '../lib/permitStages.ts'
import { useInvoiceSetting } from '../lib/receiptNo.ts'
import { formatPlanDay } from '../lib/plannedDates.ts'
import { finishChangeSuggestion, stopAdjustment } from '../lib/stopDays.ts'
import { randomKey } from '../lib/randomKey.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { parseWarrantyItems, warrantyItemDrafts, type WarrantyItemDraft } from '../lib/warranty.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import LookupNote from '../components/LookupNote.tsx'
import '../styles/case-form.css'
import { casePageApi } from '../api/casePage.ts'
import { casesApi } from '../api/cases.ts'
import { caseExportUrl, casePhotosUrl } from '../api/exportUrls.ts'
import { errorMessage } from '../api/request.ts'
import { type CaseFormPart, estimatePath } from '../lib/casePlaces.ts'
import { glideTo } from '../lib/reveal.ts'

const emptyCase: CaseInput = {
  name: '',
  clientName: '',
  clientPhone: '',
  address: '',
  areaPing: 0,
  needsPermit: false,
  permitStage: '',
  notes: '',
  warrantyStart: '',
  warrantyMonths: 12,
  startOn: '',
  finishOn: '',
  siteRules: '',
  offWeekdays: [0],
  workOnHolidays: false,
  extraOffDates: [],
  workHours: '',
  budget: 0,
}

function calendarOf(c: Partial<CaseInput>): Pick<CaseInput, 'offWeekdays' | 'workOnHolidays' | 'extraOffDates' | 'workHours'> {
  return {
    offWeekdays: c.offWeekdays ?? emptyCase.offWeekdays,
    workOnHolidays: c.workOnHolidays ?? false,
    extraOffDates: c.extraOffDates ?? [],
    workHours: c.workHours ?? '',
  }
}

async function loadStopDays(id: number) {
  const stops = await casePageApi.listStopDays(id)
  return { days: stops.days ?? [], lastChangeOn: stops.lastChangeOn ?? '' }
}

type DownloadLinkProps = { href: string; name: string; kind: string; leavesOut: string }

function DownloadLink({ href, name, kind, leavesOut }: DownloadLinkProps) {
  return (
    <a className="download-link" href={href} download>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15" />
      </svg>
      <span>
        <strong>{name}</strong>
        <span className="hint">{leavesOut}</span>
      </span>
      <span className="badge">{kind}</span>
    </a>
  )
}

function CaseFormPage() {
  const { caseId } = useParams()
  const id = caseId ? Number(caseId) : null
  const [form, setForm] = useState<CaseInput>(emptyCase)
  const [existing, setExisting] = useState<Case | null>(null)
  const [created, setCreated] = useState<Case | null>(null)
  const [formKey] = useState(randomKey)
  const [area, setArea] = useState('')
  const [budget, setBudget] = useState('')
  const [measuredTenths, setMeasuredTenths] = useState(0)
  const [months, setMonths] = useState('12')
  const [warrantyItems, setWarrantyItems] = useState<WarrantyItemDraft[]>([])
  const [invoiceInfo, setInvoiceInfo] = useState<InvoiceInfoInput>(emptyInvoiceInfo)
  const invoices = useInvoiceSetting()
  const { issuesInvoices } = invoices
  const [finishChangeReason, setFinishChangeReason] = useState('')
  const [stopSuggestion, setStopSuggestion] = useState('')
  const [adjustNotice, setAdjustNotice] = useState('')
  const adjustNoticeRef = useRef<HTMLParagraphElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const fields = useFieldError<'name' | 'area' | 'budget' | 'finishReason' | 'months'>()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const intakeParam = searchParams.get('intake')
  const returnTo = safeReturnPath(searchParams.get('return'))
  const adjustStops = searchParams.get('adjust') === 'stops'
  const askedPart = askedFormPart(useLocation().hash)
  const [openParts, setOpenParts] = useState<(CaseFormPart | 'later')[]>(askedPart ? [askedPart] : adjustStops ? ['dates'] : [])
  const [invoiceProblem, setInvoiceProblem] = useState('')
  const [warrantyProblem, setWarrantyProblem] = useState('')
  const [downloadsOpen, setDownloadsOpen] = useState(false)
  const intakeId = id === null && intakeParam ? Number(intakeParam) : null
  const clientParam = id === null && intakeId === null ? searchParams.get('client') : null
  const clientCaseId = clientParam ? Number(clientParam) : null
  const then = id === null ? searchParams.get('then') : null
  const [intakePhotoCount, setIntakePhotoCount] = useState(0)
  const [intakeReferenceCount, setIntakeReferenceCount] = useState(0)
  const [intakeMeeting, setIntakeMeeting] = useState('')
  const [holidayThroughYear, setHolidayThroughYear] = useState(0)

  useEffect(() => {
    casesApi
      .holidayCoverage()
      .then((coverage) => setHolidayThroughYear(coverage.throughYear))
      .catch(() => setHolidayThroughYear(0))
  }, [])

  const intakeInfo = useLoaded(intakeId === null ? null : `intake:${intakeId}`, () => intakeApi.get(intakeId ?? 0))
  const intake = intakeInfo.value
  const savedInfo = useLoaded(id === null ? null : `edit:${id}:${adjustStops}`, () => Promise.all([casePageApi.getCase(id ?? 0), casesApi.listWarrantyItems(id ?? 0), adjustStops ? loadStopDays(id ?? 0) : null]))
  const saved = savedInfo.value
  const clientInfo = useLoaded(clientCaseId === null ? null : `client:${clientCaseId}`, () => casePageApi.getCase(clientCaseId ?? 0))
  const clientCase = clientInfo.value
  const prefillSource = id !== null ? `edit:${id}:${adjustStops}` : intakeId !== null ? `intake:${intakeId}` : clientCaseId !== null ? `client:${clientCaseId}` : ''
  const [prefilledFrom, setPrefilledFrom] = useState('')
  const prefilled = prefilledFrom === prefillSource

  if (!prefilled && intake) {
    setPrefilledFrom(prefillSource)
    const draft = caseDraftFromIntake(intake)
    setForm((current) => ({ ...current, ...draft }))
    setArea(draft.areaPing ? String(draft.areaPing) : '')
    setBudget(wanFromBudget(draft.budget ?? 0))
    setIntakePhotoCount(intake.photoIds.length)
    setIntakeReferenceCount(intake.referencePhotoIds.length)
    setIntakeMeeting(intake.meetingOn ? meetingText(intake) : '')
  }

  if (!prefilled && clientCase) {
    setPrefilledFrom(prefillSource)
    const { clientName, clientPhone, address } = clientCase
    setForm((current) => ({ ...current, clientName, clientPhone, address }))
  }

  if (!prefilled && saved) {
    setPrefilledFrom(prefillSource)
    const [c, items, stops] = saved
    setExisting(c)
    const adjustment = stops ? stopAdjustment(stops, c.finishOn, c.workCalendar) : null
    setForm({ ...caseInput(c), siteRules: c.siteRules ?? '', ...calendarOf(c), ...(adjustment ? { finishOn: adjustment.finishOn } : {}) })
    if (adjustment) {
      setFinishChangeReason(adjustment.reason)
      setAdjustNotice(`已依上次調整後停工 ${adjustment.days} 天，把預計完工從 ${formatPlanDay(c.finishOn)} 延到 ${formatPlanDay(adjustment.finishOn)}，日期和原因都可以修改，按儲存才會生效。`)
    }
    setMonths(String(c.warrantyMonths))
    setArea(c.areaPing ? String(c.areaPing) : '')
    setBudget(wanFromBudget(c.budget ?? 0))
    setWarrantyItems(warrantyItemDrafts(items))
    setInvoiceInfo(c.invoiceInfo ?? emptyInvoiceInfo)
    if (c.archivedAt) {
      showParts('lifecycle')
    }
  }

  useEffect(() => {
    if (id === null) {
      return
    }
    loadStopDays(id)
      .then((stops) => setStopSuggestion(finishChangeSuggestion(stops)))
      .catch(() => setStopSuggestion(''))
    casePageApi
      .listMeasurements(id)
      .then((items) => setMeasuredTenths(totalPingTenths(items)))
      .catch(() => setMeasuredTenths(0))
  }, [id])

  useEffect(() => {
    if (adjustNotice) {
      adjustNoticeRef.current?.scrollIntoView?.({ block: 'center' })
    }
  }, [adjustNotice])

  useEffect(() => {
    if (askedPart && prefilled) {
      glideTo(document.getElementById(`case-${askedPart}`), { block: 'start' })
    }
  }, [askedPart, prefilled])

  const typed = [form, area, budget, months, warrantyItems, invoiceInfo, finishChangeReason]
  const [opened, setOpened] = useState({ from: '', typed })
  if (prefilled && opened.from !== prefilledFrom) {
    setOpened({ from: prefilledFrom, typed })
  }

  const autoName = autoCaseName(form)
  const caseName = form.name.trim() || autoName
  const crewCaseName = clientInCaseName({ ...form, name: form.name.trim() ? form.name : autoName })
  const budgetText = formatBudget(parseBudget(budget) ?? 0)
  const finishChanged = Boolean(existing?.finishOn) && form.finishOn !== existing?.finishOn
  const savedInvoiceInfo = existing?.invoiceInfo ?? emptyInvoiceInfo
  const invoiceInfoChanged = issuesInvoices && !sameInvoiceInfo(invoiceInfo, savedInvoiceInfo)

  function set<K extends keyof CaseInput>(key: K, value: CaseInput[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function showParts(...parts: (CaseFormPart | 'later')[]) {
    setOpenParts((current) => [...new Set([...current, ...parts])])
  }

  function fold(part: CaseFormPart) {
    return {
      id: `case-${part}`,
      plain: id === null,
      open: openParts.includes(part),
      onOpen: (open: boolean) => (open ? showParts(part) : setOpenParts((current) => current.filter((other) => other !== part))),
    }
  }

  function changeAddress(address: string) {
    const unnamed = id === null && (!form.name.trim() || form.name === districtHome(form.address))
    setForm((current) => ({ ...current, address, name: unnamed ? districtHome(address) : current.name }))
    fields.clear('name')
  }

  function changeFinishOn(finishOn: string) {
    set('finishOn', finishOn)
    if (stopSuggestion && !finishChangeReason.trim() && existing?.finishOn && finishOn !== existing.finishOn) {
      setFinishChangeReason(stopSuggestion)
      fields.clear('finishReason')
    }
  }

  async function store(onStored?: (stored: Case) => void): Promise<boolean> {
    if (!caseName) {
      fields.fail('name', '填業主姓名或地址，或取一個案件名稱')
      return false
    }
    const areaPing = area.trim() === '' ? 0 : Number(area)
    if (Number.isNaN(areaPing) || areaPing < 0) {
      fields.fail('area', '坪數請只填數字，例如 32.5')
      return false
    }
    const budgetAmount = parseBudget(budget)
    if (budgetAmount === null) {
      fields.fail('budget', '預算請填數字，例如 120 萬或 1,200,000')
      return false
    }
    if (finishChanged && !finishChangeReason.trim()) {
      showParts('dates', 'later')
      fields.fail('finishReason', '調整預計完工日請寫原因')
      return false
    }
    const warrantyMonths = Number(months)
    if (!Number.isInteger(warrantyMonths) || warrantyMonths < 1 || warrantyMonths > 120) {
      showParts('warranty')
      fields.fail('months', '保固月數請填 1 到 120 的整數')
      return false
    }
    const wrongInvoice = invoiceInfoChanged ? invoiceInfoError(invoiceInfo) : ''
    setInvoiceProblem(wrongInvoice)
    if (wrongInvoice) {
      showParts('invoice', 'later')
      return false
    }
    const parsedItems = parseWarrantyItems(warrantyItems)
    setWarrantyProblem('error' in parsedItems ? parsedItems.error : '')
    if ('error' in parsedItems) {
      showParts('warranty')
      return false
    }
    setBusy(true)
    setError('')
    try {
      if (id !== null) {
        await casesApi.replaceWarrantyItems(id, parsedItems.items)
      }
      const input = { ...form, name: form.name.trim() ? form.name : caseName, areaPing, budget: budgetAmount, warrantyMonths }
      const newCase = { ...input, key: `${formKey}:${prefillSource}` }
      const stored =
        id !== null
          ? await casesApi.updateCase(id, input, finishChanged ? finishChangeReason : '')
          : intakeId !== null
            ? await intakeApi.createCase(intakeId, newCase)
            : await casesApi.createCase(newCase)
      if (id === null) {
        setCreated(stored)
      }
      if (invoiceInfoChanged) {
        await casesApi.setCaseInvoiceInfo(stored.id, normalizeInvoiceInfo(invoiceInfo))
      }
      onStored?.(stored)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  function goOn(stored: Case) {
    leaveQuietly(() => {
      if (then === 'estimate') {
        navigate(estimatePath(stored.id), { replace: true, state: { startEstimate: true } })
      } else if (then === 'first-meeting') {
        navigate(firstMeetingPath(stored.id), { replace: true })
      } else {
        navigate(returnTo ?? `/cases/${stored.id}`, { replace: true, state: id !== null && finishChanged ? { finishChangeSaved: true } : undefined })
      }
    })
  }

  const { form: page } = useKeepTyping({ value: prefilled ? typed : opened.typed, saved: opened.typed, what: form.name.trim() || '案件資料', save: () => store() })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store(goOn)
  }

  if (id !== null && savedInfo.missing) {
    return <MissingCasePage title="編輯案件" />
  }

  if (!prefilled) {
    const source = id !== null ? savedInfo : intakeId !== null ? intakeInfo : clientInfo
    const back = id !== null ? `/cases/${id}` : intakeId !== null ? '/intakes' : `/cases/${clientCaseId}`
    const failed = id !== null ? source.error : intakeId !== null ? `需求調查沒載入，先不要重填：${source.error}` : `業主資料沒帶進來：${source.error}`
    return (
      <main className="page">
        <PageHeader title={id === null ? '新增案件' : '編輯案件'} backTo={back} />
        {source.phase === 'failed' ? <LoadRetryNotice text={failed} onRetry={source.reload} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const laterFields = (
    <>
      <FormFold title="日期" now={datesNow(form)} {...fold('dates')}>
        <div className="grid-2">
          <label className="field">
            <span>預計開工</span>
            <input className="input" type="date" value={form.startOn} onChange={(e) => set('startOn', e.target.value)} />
          </label>
          <label className="field">
            <span>
              預計完工
              <SeenBy who="client" />
            </span>
            <input className="input" type="date" min={form.startOn || undefined} value={form.finishOn} onChange={(e) => changeFinishOn(e.target.value)} />
          </label>
        </div>
        {finishChanged && adjustNotice && (
          <p ref={adjustNoticeRef} className="notice" role="status">
            {adjustNotice}
          </p>
        )}
        {finishChanged && (
          <label className="field">
            <span>
              為什麼調整完工日
              <SeenBy who="client" />
            </span>
            <textarea
              className="input"
              rows={2}
              maxLength={500}
              value={finishChangeReason}
              placeholder="例：業主追加衛浴變更，多 10 個工作天"
              {...fields.control('finishReason')}
              onChange={(e) => {
                setFinishChangeReason(e.target.value)
                fields.clear('finishReason')
              }}
            />
            <ErrorText id={fields.errorId('finishReason')} message={fields.message('finishReason')} />
            {stopSuggestion && finishChangeReason === stopSuggestion && <span className="hint">已依上次調整後的停工紀錄帶入，可以修改。</span>}
          </label>
        )}
      </FormFold>
      <FormFold title="許可" now={permitNow(form)} {...fold('permit')}>
        <label className="checkbox">
          <input type="checkbox" checked={form.needsPermit} onChange={(e) => set('needsPermit', e.target.checked)} />
          需要申請室內裝修許可
        </label>
        {form.needsPermit && (
          <label className="field">
            <span>許可進度</span>
            <select className="input" value={form.permitStage} onChange={(e) => set('permitStage', e.target.value as PermitStage)}>
              {permitStages.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <HelpFold topic="什麼時候要申請">
          動到固著天花板、內部牆面、1.2 公尺以上固定隔屏或分間牆，且屬供公眾使用建築物或經認定的建築物時需申請（建築物室內裝修管理辦法第 2、3 條）。
        </HelpFold>
      </FormFold>
      <FormFold title="工地與可施工日" now={siteNow(form)} {...fold('site')}>
        <label className="field">
          <span>
            工地須知
            <SeenBy who="crew" />
          </span>
          <textarea
            className="input"
            rows={4}
            maxLength={1000}
            value={form.siteRules}
            placeholder={'例：平日 9:00–17:00 可施工，假日禁止敲打\n電梯要先跟管理室登記、鋪保護板\n管理室 02-2700-1234，停車請停 B2 訪客位\n大門密碼 1234#'}
            onChange={(e) => set('siteRules', e.target.value)}
          />
          <span className="hint">業主看不到。</span>
        </label>
        <WorkCalendarFields value={form} startOn={form.startOn} finishOn={form.finishOn} holidayThroughYear={holidayThroughYear} onChange={(patch) => setForm((current) => ({ ...current, ...patch }))} />
      </FormFold>
      <LookupNote need={invoices} loading="正在載入發票設定…" failed="工作室設定沒載入，不確定要不要填發票資訊。" />
      {issuesInvoices && (
        <FormFold title="發票資訊" now={invoiceNow(invoiceInfo)} {...fold('invoice')}>
          {existing?.invoiceInfo?.source === 'client' && !invoiceInfoChanged && (
            <p>
              <span className="badge">業主填寫</span>
            </p>
          )}
          <InvoiceInfoFields
            value={invoiceInfo}
            types={['', 'personal', 'company']}
            personPlaceholder={form.clientName ? `不填就用業主姓名（${form.clientName}）` : '不填就用業主姓名'}
            onChange={(next) => {
              setInvoiceInfo(next)
              setInvoiceProblem('')
            }}
          />
          <ErrorText message={invoiceProblem} reveal />
          <p className="hint">業主也能在請款連結自己填。</p>
        </FormFold>
      )}
    </>
  )

  return (
    <main className="page page--with-bar">
      <PageHeader title={id === null ? '新增案件' : '編輯案件'} backTo={id !== null ? (returnTo ?? `/cases/${id}`) : created ? `/cases/${created.id}` : intakeId !== null ? '/intakes' : clientCaseId !== null ? `/cases/${clientCaseId}` : '/'} />
      <form ref={page} className="stack" onSubmit={handleSubmit}>
        {clientCase && <p className="notice">已帶入「{clientCase.name}」的業主資料；地址不同的話記得改。</p>}
        {intakeId !== null && <p className="notice">已帶入新客需求調查{intakePhotoCount > 0 && `，${intakePhotoCount} 張現況照片會放進第一篇施工日誌`}{intakeReferenceCount > 0 && `，${intakeReferenceCount} 張參考照片會另放一篇`}{intakeMeeting && `，${intakeMeeting}會放進「業主到場」行程`}；建立後對方就不能再修改需求調查。</p>}
        <div className="grid-2">
          <label className="field">
            <span>業主姓名</span>
            <input className="input" value={form.clientName} onChange={(e) => set('clientName', e.target.value)} />
          </label>
          <label className="field">
            <span>業主電話</span>
            <input className="input" type="tel" value={form.clientPhone} onChange={(e) => set('clientPhone', e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>地址</span>
          <input className="input" value={form.address} onChange={(e) => changeAddress(e.target.value)} />
        </label>
        <label className="field">
          <span>案件名稱</span>
          <input
            className="input"
            value={form.name}
            placeholder={autoName ? `不填就叫「${autoName}」` : '例：信義區住宅'}
            {...fields.control('name')}
            onChange={(e) => {
              set('name', e.target.value)
              fields.clear('name')
            }}
          />
          <ErrorText id={fields.errorId('name')} message={fields.message('name')} />
        </label>
        {crewCaseName && (
          <div className="chip-row">
            <span className="hint">師傅也看得到案名，裡面有業主的稱呼。</span>
            {crewCaseName.suggestion && (
              <button type="button" className="chip-link" onClick={() => set('name', crewCaseName.suggestion)}>
                改成「{crewCaseName.suggestion}」
              </button>
            )}
          </div>
        )}
        <div className="grid-2">
          <label className="field">
            <span>坪數</span>
            <input
              className="input"
              inputMode="decimal"
              placeholder="例：32.5"
              value={area}
              {...fields.control('area')}
              onChange={(e) => {
                setArea(e.target.value)
                fields.clear('area')
              }}
            />
            <ErrorText id={fields.errorId('area')} message={fields.message('area')} />
          </label>
          <label className="field">
            <span>
              業主預算
              <SeenBy who="me" />
            </span>
            <span className="budget-field">
              <WanInput
                placeholder="例：120"
                value={budget}
                {...fields.control('budget')}
                onChange={(text) => {
                  setBudget(text)
                  fields.clear('budget')
                }}
              />
            </span>
            {fields.message('budget') ? <ErrorText id={fields.errorId('budget')} message={fields.message('budget')} /> : budgetText && <span className="hint">{budgetText}</span>}
          </label>
        </div>
        {measuredTenths > 0 && (
          <div className="row">
            <span className="hint">丈量合計 {formatTenths(measuredTenths)} 坪</span>
            {Number(area) !== measuredTenths / 10 && (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => {
                  setArea(formatTenths(measuredTenths))
                  fields.clear('area')
                }}
              >
                帶入坪數
              </button>
            )}
          </div>
        )}
        <label className="field">
          <span>想怎麼住、備註</span>
          <textarea className="input" rows={3} value={form.notes} placeholder={'例：兩大一小，常下廚\n想要大餐桌、很多收納'} onChange={(e) => set('notes', e.target.value)} />
        </label>
        {id === null ? (
          <details className="form-fold" open={openParts.includes('later')} onToggle={(event) => (event.currentTarget.open ? showParts('later') : setOpenParts([]))}>
            <summary>
              工地、許可與發票
              <span className="form-fold__later">開工前再填</span>
            </summary>
            <div className="stack">{laterFields}</div>
          </details>
        ) : (
          laterFields
        )}
        {existing && (
          <FormFold title="保固" now={warrantyNow(form, months, warrantyItems.length)} {...fold('warranty')}>
            <div className="grid-2">
              <label className="field">
                <span>保固起算日</span>
                <input className="input" type="date" value={form.warrantyStart} onChange={(e) => set('warrantyStart', e.target.value)} />
              </label>
              <label className="field">
                <span>保固月數</span>
                <input
                  className="input"
                  inputMode="numeric"
                  value={months}
                  {...fields.control('months')}
                  onChange={(e) => {
                    setMonths(e.target.value)
                    fields.clear('months')
                  }}
                />
                <ErrorText id={fields.errorId('months')} message={fields.message('months')} />
              </label>
            </div>
            {!form.warrantyStart && <p className="hint">沒填起算日，就從業主簽驗收那天起算。</p>}
            <WarrantyItemsEditor
              items={warrantyItems}
              onChange={(items) => {
                setWarrantyItems(items)
                setWarrantyProblem('')
              }}
            />
            <ErrorText message={warrantyProblem} reveal />
          </FormFold>
        )}
        {created && error && <p className="notice">案件已經建立，發票資訊還沒存。</p>}
        <ErrorText message={error} reveal />
        <ActionBar>
          <button className="button button--primary" type="submit" disabled={busy}>
            {id === null && !created ? '建立案件' : '儲存'}
          </button>
        </ActionBar>
      </form>
      {existing && (
        <section className="stack case-more" aria-label="下載、分享與封存">
          <FormFold id="case-download" title="下載" now="資料、照片" open={downloadsOpen} onOpen={setDownloadsOpen}>
            <DownloadLink href={caseExportUrl(existing.id)} name="案件資料" kind="JSON" leavesOut="不含照片" />
            <DownloadLink href={casePhotosUrl(existing.id)} name="案件照片" kind="ZIP" leavesOut="不含支出收據，可以交給業主" />
          </FormFold>
          <PeerShareCard caseId={existing.id} caseName={existing.name} />
          {!existing.sample && (
            <FormFold title="封存與刪除" now={existing.archivedAt ? '已封存' : '使用中'} {...fold('lifecycle')}>
              <CaseLifecycle caseData={existing} onChanged={setExisting} onDeleted={() => leaveQuietly(() => navigate('/', { replace: true }))} />
            </FormFold>
          )}
        </section>
      )}
    </main>
  )
}

export default CaseFormPage
