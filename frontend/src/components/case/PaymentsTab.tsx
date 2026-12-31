import MoneyField from '../MoneyField.tsx'
import UndoNotice from '../UndoNotice.tsx'
import { useUndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { useRowMenu } from '../useRowMenu.tsx'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router'
import { api } from '../../api/client.ts'
import type { Case, Expense, ExtraRevision, LinkState, MilestoneInput, MilestoneTrigger, MilestoneTriggerInput, PaymentMethod, PaymentMilestone, Payments, Quote, TradeTriggerKind, TransferReport } from '../../api/types.ts'
import { milestoneSplitAnchor, combinedBillingWaitText, earlierUnpaidText, earlyRequestText, metConditionText, triggerName, triggerSettingLabel } from '../../lib/billingTrigger.ts'
import { formatDate, formatNearDate, formatMoney, moneyExample, parseMoney, todayInTaipei, unbrokenMoney } from '../../lib/format.ts'
import { amountOfPercent, parsePercent, percentOf, percentText, type QuoteTradeAmount, remainingMilliPercent, renamedStepsText, type SplitPreset, splitByPercents, splitPresets, stepsForQuoteTrades, termsMismatchWarning, toMilliPercent } from '../../lib/milestoneSplit.ts'
import { openedLabel, receiptOpenedLabel, sendPhase } from '../../lib/linkOpens.ts'
import { feesComeLast, nextInstallment, whenBillableText } from '../../lib/installmentFold.ts'
import { agreedBreakdowns, agreedShares, roughTime } from '../../lib/moneyLineState.ts'
import { defaultPaymentDue, plannedDueText } from '../../lib/paymentDue.ts'
import { combinedRequestLabel, unpaidRequested, checkBankText, dismissedReportMessage, overpaymentOffsetHint, partlyPaid, paymentBalanceText, paymentMessage, readPayment, receiptMessage, remindedText, totalBilledDue, transferReportSummary } from '../../lib/payments.ts'
import { revealTransferBatch, sharesTransfer } from '../../lib/sharedTransfer.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { type ActiveSend, requestLineLabel, type SendTone, unsentToday } from '../../lib/activeSend.ts'
import { revealField, revealWhenSettled, glideTo } from '../../lib/reveal.ts'
import { markLinkSent } from '../../lib/sentLinks.ts'
import { lineShareUrl, messageWithLink } from '../../lib/share.ts'
import { useInvoiceSetting, useReceiptNoInput } from '../../lib/receiptNo.ts'
import { invoiceCopyText } from '../../lib/invoiceInfo.ts'
import CopyInvoiceDetails from '../CopyInvoiceDetails.tsx'
import CombinedPaymentReminder from '../CombinedPaymentReminder.tsx'
import { CombinedPaymentForm, CombinedPaymentSend } from '../CombinedPaymentRequest.tsx'
import ActionBar from '../ActionBar.tsx'
import CashGapAsk from '../cash/CashGapAsk.tsx'
import AdvanceItemList from '../AdvanceItemList.tsx'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import ShareActions from '../ShareActions.tsx'
import StudioGateNotice from '../StudioGateNotice.tsx'
import { useSendOnce } from '../../lib/sendOnce.ts'
import { differs, useGuardedClose, useKeepTyping, useNothingUnsaved, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { movedEarlier } from '../../lib/movedEarlier.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import { useStudioGate } from '../../lib/useStudioGate.ts'
import { useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import { stageToOpen } from '../../lib/paymentStory.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import PaymentDueEditor from '../PaymentDueEditor.tsx'
import PaymentMethodFields from '../PaymentMethodFields.tsx'
import PaymentRecordEditor from './PaymentRecordEditor.tsx'
import DismissReportForm from './DismissReportForm.tsx'
import PaymentStory from './PaymentStory.tsx'
import InstallmentFoldHead from './InstallmentFoldHead.tsx'
import InstallmentSum from './InstallmentSum.tsx'
import RequestTools from './RequestTools.tsx'
import DeletedPayments from './DeletedPayments.tsx'
import TransferBatches from './TransferBatches.tsx'
import BatchedReport from './BatchedReport.tsx'
import LookupNote from '../LookupNote.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import '../../styles/billing-due.css'
import '../../styles/final-payment.css'
import Money from '../Money.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { paymentsApi } from '../../api/payments.ts'
import { photoUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay } from '../../lib/dateText.ts'
import { billingDueAnchor, installmentAnchor } from '../../lib/casePlaces.ts'
import { hasGreeting } from '../../lib/myWords.ts'
import { combinedPaymentTotal, installmentLabel, billingReadyMilestones } from '../../lib/installments.ts'
import { dueOnBill, paymentShortfall, latestPayment, paymentMethodText } from '../../lib/paymentText.ts'
import type { FindOpen } from '../../lib/useLinkOpens.ts'
import { useLinkOpens } from '../../lib/useLinkOpens.ts'

type Props = { caseData: Case; onChanged: () => void }

type DraftMilestone = { key: number; name: string; amount: string; percent?: string; percentMilli?: number }

let lastDraftKey = 0

function nextDraftKey(): number {
  lastDraftKey += 1
  return lastDraftKey
}

type SplitField = `${'name' | 'amount'}-${number}`

function splitRowId(key: number): string {
  return `split-row-${key}`
}

function toDrafts(inputs: MilestoneInput[]): DraftMilestone[] {
  return inputs.map((input) => ({ key: nextDraftKey(), name: input.name, amount: String(input.amount), percentMilli: input.percentMilli }))
}

function splitChanged(drafts: DraftMilestone[], milestones: MilestoneInput[]): boolean {
  return drafts.length !== milestones.length || drafts.some(({ name, amount }, index) => name.trim() !== milestones[index].name || parseMoney(amount) !== milestones[index].amount)
}

function agreedQuote(quotes: unknown): Quote | undefined {
  if (!Array.isArray(quotes)) {
    return undefined
  }
  const byVersion = [...(quotes as Quote[])].sort((a, b) => b.version - a.version)
  return byVersion.find((quote) => quote.status === 'confirmed') ?? byVersion[0]
}

function presetHintText(preset: SplitPreset, tradeItems: QuoteTradeAmount[]): string {
  const { renamed } = stepsForQuoteTrades(preset.steps, tradeItems)
  const editable = '期別名稱可以在下面「期別名稱」直接改，按「儲存節點」才生效。'
  return renamed.length > 0 ? `報價沒有範本寫的工種，已把${renamedStepsText(renamed)}；${editable}` : editable
}

function presetMatches(preset: SplitPreset, drafts: DraftMilestone[], total: number, tradeItems: QuoteTradeAmount[]): boolean {
  const split = splitByPercents(total, stepsForQuoteTrades(preset.steps, tradeItems).steps)
  return split.length === drafts.length && split.every((part, index) => part.name === drafts[index].name.trim() && part.amount === parseMoney(drafts[index].amount))
}

function differenceText(difference: number, base: string): string {
  if (difference === 0) {
    return `剛好等於${base}`
  }
  return difference > 0 ? `還差 ${formatMoney(difference)}` : `超過 ${formatMoney(-difference)}`
}

function isFinalPayment(drafts: DraftMilestone[], { finalPayment, suggested }: { finalPayment: number; suggested: MilestoneInput[] }): boolean {
  return finalPayment > 0 && !splitChanged(drafts, suggested)
}

const requestCooldownMs = 800

function sameDrafts(drafts: DraftMilestone[], others: DraftMilestone[]): boolean {
  const typed = (list: DraftMilestone[]) => list.map(({ name, amount, percentMilli }) => ({ name, amount, percentMilli }))
  return !differs(typed(drafts), typed(others))
}

function splitOf({ milestones, suggested }: Payments) {
  return milestones.length > 0 ? milestones : suggested
}

function PaymentsTab({ caseData, onChanged }: Props) {
  const [payments, setPayments] = useState<Payments | null>(null)
  const [drafts, setDrafts] = useState<DraftMilestone[]>([])
  const [savedDrafts, setSavedDrafts] = useState<DraftMilestone[] | null>(null)
  const quoteInfo = useLoaded(`quotes:${caseData.id}`, () => api.listQuotes(caseData.id).then((quotes) => agreedQuote(quotes) ?? null))
  const quoteTerms = quoteInfo.value?.terms ?? ''
  const quoteTradeItems: QuoteTradeAmount[] = (quoteInfo.value?.items ?? []).map((item) => ({ trade: item.trade, amount: item.amount }))
  const [pickedPreset, setPickedPreset] = useState<SplitPreset | null>(null)
  const termsUnseen = useRef(false)
  const [presetHint, setPresetHint] = useState('')
  const [error, setError] = useState('')
  const [splitError, setSplitError] = useState('')
  const splitField = useFieldError<SplitField>()
  const [requesting, setRequesting] = useState(false)
  const requestingRef = useRef(false)
  const [activeSend, setActiveSend] = useState<ActiveSend | null>(null)
  const [sentIds, setSentIds] = useState<number[]>([])
  const [passedOwedId, setPassedOwedId] = useState<number | null>(null)
  const owedRow = useRef<MilestoneRowHandle>(null)
  const [requestDues, setRequestDues] = useState<Record<number, string>>({})
  const [confirmingEarlyId, setConfirmingEarlyId] = useState<number | null>(null)
  const [combinedOpen, setCombinedOpen] = useState(false)
  const [savingOutlook, setSavingOutlook] = useState(false)
  const dueSection = useRef<HTMLDivElement>(null)
  const splitForm = useRef<HTMLDetailsElement>(null)
  const { hash, key: visit } = useLocation()
  const findOpen = useLinkOpens(caseData.id)
  const studioGate = useStudioGate('payment')
  const invoices = useInvoiceSetting()
  const milestoneSaving = useSingleRun()
  const [checkingId, setCheckingId] = useState<number | null>(null)
  const requestLatest = useLatestCallback((id: number) => void requestPayment(id))
  const guardedRequest = (id: number) => {
    setCheckingId(id)
    studioGate.guard(() => requestLatest(id))
  }

  const splitTyped = payments !== null && splitChanged(drafts, splitOf(payments))
  const [feesLast, setFeesLast] = useState(false)
  function showLoaded(result: Payments) {
    if (payments === null) {
      setFeesLast(feesComeLast(result))
    }
    setPayments(result)
    if (!splitTyped) {
      setDrafts(toDrafts(splitOf(result)))
    }
  }

  const { load, changed } = useFreshLoad(caseData.id, () => casePageApi.listPayments(caseData.id), showLoaded, (failure) => setError(errorMessage(failure)))

  const today = todayInTaipei()
  const milestones = payments?.milestones ?? []
  const beforeConfirm = payments?.splitBase?.basis === 'quote'
  const billingStarted = milestones.some((m) => m.requestedAt !== null)
  const draftTotal = drafts.reduce((sum, d) => sum + (parseMoney(d.amount) ?? 0), 0)
  const owedIndex = milestones.findIndex(partlyPaid)
  const owed = owedIndex >= 0 ? milestones[owedIndex] : undefined
  const allPayments = [...(payments?.designFees ?? []), ...milestones, ...(payments?.advances ?? [])]
  const justRequested = activeSend?.kind === 'request' ? unpaidRequested(allPayments).find((m) => m.id === activeSend.id) : undefined
  const justBilled = justRequested?.id === owed?.id ? undefined : justRequested
  const billingReady = [...billingReadyMilestones(payments?.designFees ?? []), ...(beforeConfirm ? [] : billingReadyMilestones(milestones))]
  const confirmingEarly = allPayments.find((m) => m.id === confirmingEarlyId && m.status === 'pending')
  const firstDueId = billingReady[0]?.id ?? 0
  const next = beforeConfirm ? undefined : nextInstallment(allPayments, billingReady)
  const outlook = payments?.outlook
  const hasOutlook = outlook !== undefined && (outlook.hidden || Object.keys(outlook.estimates).length > 0)
  const hasDue = billingReady.length > 0
  const billedLink = justBilled && findOpen('payment', justBilled.id)
  const justSent = ['sent', 'seen'].includes(sendPhase(billedLink))
  const inBarId = combinedOpen || confirmingEarly ? undefined : justBilled?.id
  const unsent = activeSend || combinedOpen ? [] : unsentToday(allPayments, (id) => sentIds.includes(id) || sendPhase(findOpen('payment', id)) !== 'unsent', today)
  const together = activeSend?.kind === 'combined' ? allPayments.filter(({ id, status }) => status === 'requested' && activeSend.ids.includes(id)) : unsent.length > 1 ? unsent : []
  const unsentId = unsent.length === 1 ? unsent[0].id : undefined
  const awaitingPayment = unpaidRequested(milestones).filter((m) => dueOnBill(m) > 0)
  const openId = stageToOpen({ justRequested, ready: billingReady, unsentId, next, stages: [...milestones, ...(payments?.designFees ?? []), ...(payments?.advances ?? [])] })?.id
  const dueTogether = totalBilledDue(allPayments)
  const owedInBar = owed !== undefined && owed.id !== passedOwedId
  const actingInBar = combinedOpen || confirmingEarly || justBilled ? undefined : owedInBar ? owed.id : billingReady.length === 1 ? billingReady[0].id : undefined
  const barLeads = combinedOpen || confirmingEarly !== undefined || justBilled !== undefined || owedInBar || hasDue
  const milestoneTotal = milestones.reduce((sum, m) => sum + m.amount, 0)
  const contractTotal = payments?.splitBase?.total ?? caseData.summary.contractTotal
  const finalPayment = payments?.splitBase?.finalPayment ?? 0
  const finalChosen = payments !== null && isFinalPayment(drafts, { finalPayment, suggested: payments.suggested })
  const baseLabel = beforeConfirm ? '報價' : '合約'
  const unbilled = contractTotal + (caseData.summary.refundedTotal ?? 0) - milestoneTotal
  const agreedLines = milestones.map((m) => ({ amount: m.amount, changes: (m.adjustments ?? []).map((a) => a.amount) }))
  const breakdowns = agreedBreakdowns(agreedLines)
  const shares = agreedShares(agreedLines)
  useEffect(() => {
    const due = hasDue && hash === `#${billingDueAnchor}` ? document.getElementById(installmentAnchor(firstDueId)) : null
    return due ? revealWhenSettled(due) : undefined
  }, [hasDue, firstDueId, hash, visit])

  const timeline = useRef<HTMLOListElement>(null)
  const loaded = payments !== null
  useEffect(() => {
    const linked = loaded && hash.startsWith('#payment-') ? document.getElementById(hash.slice(1)) : null
    return linked ? revealWhenSettled(linked) : undefined
  }, [loaded, hash, visit])
  useEffect(() => {
    const target = splitForm.current ?? timeline.current
    if (!loaded || hash !== `#${milestoneSplitAnchor}` || !target) {
      return undefined
    }
    splitForm.current?.setAttribute('open', '')
    return revealWhenSettled(target)
  }, [loaded, hash, visit])

  async function showEstimates(shown: boolean) {
    setSavingOutlook(true)
    try {
      setPayments(await paymentsApi.setPaymentOutlook(caseData.id, !shown))
      changed()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setSavingOutlook(false)
    }
  }

  const refresh = () => {
    void load()
    onChanged()
  }

  const draftsNow = useLatestCallback(() => drafts)

  async function saveMilestones(): Promise<boolean> {
    const inputs: MilestoneInput[] = []
    for (const [index, draft] of drafts.entries()) {
      const amount = parseMoney(draft.amount)
      if (!draft.name.trim()) {
        setSplitError(`還沒儲存，第 ${index + 1} 期沒有名稱`)
        splitField.fail(`name-${draft.key}`, '請填期別名稱')
        return false
      }
      if (amount === null || amount < 0) {
        setSplitError(`還沒儲存，第 ${index + 1} 期的金額不對`)
        splitField.fail(`amount-${draft.key}`, `金額${moneyExample}`)
        return false
      }
      inputs.push({ name: draft.name.trim(), amount, percentMilli: draft.percentMilli })
    }
    try {
      const result = await paymentsApi.replacePayments(caseData.id, inputs)
      setPayments(result)
      changed()
      onChanged()
      if (!sameDrafts(draftsNow(), drafts)) {
        setSplitError('儲存的同時內容又改了，剛改的還沒存，請再按一次')
        return false
      }
      const saved = toDrafts(result.milestones)
      setDrafts(saved)
      setSavedDrafts(saved)
      setSplitError('')
      return true
    } catch (failure) {
      setSplitError(errorMessage(failure))
      return false
    }
  }

  function showInstallments(latest: Payments) {
    setPayments(latest)
    setDrafts(toDrafts(latest.milestones))
    setSavedDrafts(null)
    changed()
    onChanged()
  }

  const nothingUnsaved = useNothingUnsaved()
  useUnsavedEdit({ dirty: !billingStarted && splitTyped, what: '付款節點', save: saveMilestones, element: splitForm, notSent: milestones.length === 0 })
  const { form: plannedDues } = useKeepTyping<HTMLDivElement>({ value: allPayments.some(({ id, status }) => status === 'pending' && requestDues[id]), saved: false, what: '還沒請款的付款期限' })

  function lockRequests(): boolean {
    if (requestingRef.current) {
      return false
    }
    requestingRef.current = true
    setRequesting(true)
    return true
  }

  function releaseRequestsLater() {
    window.setTimeout(() => {
      requestingRef.current = false
      setRequesting(false)
    }, requestCooldownMs)
  }

  async function requestPayment(id: number) {
    if (!lockRequests()) {
      return
    }
    try {
      await paymentsApi.requestPayment(id, requestDues[id])
      setError('')
      setCombinedOpen(false)
      setActiveSend({ kind: 'request', id })
      onChanged()
      await load()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      releaseRequestsLater()
    }
  }

  function requestOrAsk(milestone: PaymentMilestone) {
    if (!nothingUnsaved()) {
      return
    }
    if (combinedOpen) {
      closeCombined()
    }
    if (earlyRequestText(milestone, today) === '') {
      guardedRequest(milestone.id)
    } else if (lockRequests()) {
      setConfirmingEarlyId(milestone.id)
      releaseRequestsLater()
    }
  }

  function requestAnyway(milestone: PaymentMilestone) {
    setConfirmingEarlyId(null)
    guardedRequest(milestone.id)
  }

  function planDue(id: number) {
    return { dueOn: requestDues[id] ?? '', onPlan: (dueOn: string) => setRequestDues((current) => ({ ...current, [id]: dueOn })) }
  }

  const combinedItems = billingReady.map((m) => ({ milestoneId: m.id, name: installmentLabel(m), amount: m.amount }))

  function openCombined() {
    if (!nothingUnsaved()) {
      return
    }
    flushSync(() => setCombinedOpen(true))
    glideTo(dueSection.current, { block: 'start' })
  }

  function markSent(...ids: number[]) {
    setSentIds((current) => [...current, ...ids])
  }

  function toneOf(kind: 'batch' | 'combined' | 'reminder'): SendTone {
    return activeSend?.kind === kind ? 'primary' : 'secondary'
  }

  function sendingOf({ id }: PaymentMilestone): RowSending {
    const active = activeSend?.kind === 'request' ? activeSend.id : barLeads ? undefined : unsentId
    return {
      checking: studioGate.checking && checkingId === id,
      request: inBarId === id ? 'elsewhere' : active === id ? 'primary' : 'secondary',
      reply: activeSend?.kind === 'reply' && activeSend.id === id ? 'primary' : 'secondary',
      justRequested: justRequested?.id === id,
      opens: openId === id,
      actsInBar: actingInBar === id,
      leads: openId === id && !barLeads && !activeSend && unsentId !== id && together.length === 0,
      together: together.some((other) => other.id === id) ? { count: together.length, onShow: () => glideTo(dueSection.current, { block: 'start' }) } : undefined,
      dueTogether,
      onReply: () => setActiveSend({ kind: 'reply', id }),
      onSent: () => markSent(id),
    }
  }

  function showCombined(requested: PaymentMilestone[]) {
    setActiveSend({ kind: 'combined', ids: requested.map(({ id }) => id) })
    refresh()
    if (dueSection.current) {
      revealWhenSettled(dueSection.current)
    }
  }

  function closeCombined() {
    markSent(...together.map(({ id }) => id))
    setCombinedOpen(false)
    setActiveSend(null)
  }

  function moveOnToNext() {
    if (!lockRequests()) {
      return
    }
    if (justBilled) {
      markSent(justBilled.id)
    }
    setActiveSend(null)
    setPassedOwedId(owed?.id ?? null)
    releaseRequestsLater()
  }

  function updateDraft(index: number, patch: Partial<DraftMilestone>) {
    setDrafts(drafts.map((d, i) => (i === index ? { ...d, ...patch } : d)))
    setSplitError('')
    if (patch.name !== undefined) {
      splitField.clear(`name-${drafts[index].key}`)
    }
    if (patch.amount !== undefined) {
      splitField.clear(`amount-${drafts[index].key}`)
    }
  }

  function insertDraft(index: number) {
    const added: DraftMilestone = { key: nextDraftKey(), name: '', amount: '0' }
    flushSync(() => {
      setDrafts(drafts.toSpliced(index, 0, added))
      setSplitError('')
    })
    revealField(document.getElementById(splitRowId(added.key))?.querySelector('input'))
  }

  function moveDraftUp(index: number) {
    const row = document.getElementById(splitRowId(drafts[index].key))
    const top = row?.getBoundingClientRect().top ?? 0
    flushSync(() => {
      setDrafts(movedEarlier(drafts, index))
      setSplitError('')
    })
    if (row) {
      window.scrollBy(0, row.getBoundingClientRect().top - top)
    }
  }

  function updateDraftPercent(index: number, text: string) {
    const percent = parsePercent(text)
    const patch: Partial<DraftMilestone> = { percent: text }
    if (percent !== null) {
      patch.amount = String(amountOfPercent(contractTotal, percent))
      patch.percentMilli = toMilliPercent(percent)
    }
    updateDraft(index, patch)
  }

  function draftPercentValue(draft: DraftMilestone): string {
    if (draft.percent !== undefined) {
      return draft.percent
    }
    const percent = percentOf(parseMoney(draft.amount) ?? 0, contractTotal)
    return percent === null ? '' : String(percent)
  }

  const removal = useUndoableRemoval(drafts, setDrafts)

  function balanceLastDraft() {
    const last = drafts.length - 1
    const othersTotal = drafts.slice(0, last).reduce((sum, d) => sum + (parseMoney(d.amount) ?? 0), 0)
    updateDraft(last, { amount: String(contractTotal - othersTotal), percentMilli: remainingMilliPercent(drafts.slice(0, last)) })
  }

  const termsWarning = finalChosen ? '' : termsMismatchWarning(quoteTerms, drafts.map((d) => parseMoney(d.amount) ?? 0), contractTotal)
  const locked = requesting || studioGate.checking

  const presetChoice = useWhenLoaded([quoteInfo], () => {
    if (pickedPreset) {
      applyPreset(pickedPreset)
    }
  })

  function applyPreset(preset: SplitPreset) {
    setDrafts(toDrafts(splitByPercents(contractTotal, stepsForQuoteTrades(preset.steps, quoteTradeItems).steps)))
    setPresetHint(presetHintText(preset, quoteTradeItems))
  }

  function pickFinalPayment() {
    setPickedPreset(null)
    setPresetHint('')
    setSplitError('')
    setDrafts(toDrafts(payments?.suggested ?? []))
  }

  function pickPreset(preset: SplitPreset) {
    setPickedPreset(preset)
    if (quoteInfo.phase === 'ready') {
      applyPreset(preset)
      return
    }
    presetChoice.start()
  }

  const milestoneSave = useWhenLoaded([quoteInfo], () => {
    if (termsUnseen.current && termsWarning) {
      termsUnseen.current = false
      setSplitError('分期和報價備註寫的不一樣，看一下上面的提醒，沒問題再按一次「儲存節點」')
      return
    }
    void milestoneSaving.run(saveMilestones)
  })

  function saveOnceTermsKnown() {
    termsUnseen.current = quoteInfo.phase !== 'ready'
    milestoneSave.start()
  }

  const savingMilestones = milestoneSave.waiting || milestoneSaving.busy
  const balanceTarget = contractTotal - drafts.slice(0, -1).reduce((sum, d) => sum + (parseMoney(d.amount) ?? 0), 0)

  const designFees = payments && (
    <DesignFees
      caseData={caseData}
      fees={payments.designFees}
      extraRevision={payments.extraRevision}
      findOpen={findOpen}
      requesting={locked}
      planDue={planDue}
      onRequest={requestOrAsk}
      sendingOf={sendingOf}
      due={billingReady}
      onChanged={refresh}
      onError={setError}
    />
  )

  return (
    <section className="stack">
      <ErrorText message={error} reveal />
      {payments && <TransferBatches caseData={caseData} milestones={[...payments.designFees, ...payments.milestones, ...payments.advances]} onChanged={refresh} onError={setError} onReply={() => setActiveSend({ kind: 'batch' })} lineTone={toneOf('batch')} />}
      {!combinedOpen && together.length > 0 && (
        <div ref={dueSection} className="billing-due">
          <CombinedPaymentSend
            caseName={caseData.name}
            clientName={caseData.clientName}
            requested={together}
            owedBefore={dueTogether - combinedPaymentTotal(together)}
            lineTone={barLeads ? toneOf('combined') : 'primary'}
            onSent={() => setActiveSend({ kind: 'combined', ids: together.map(({ id }) => id) })}
            onDone={closeCombined}
          />
        </div>
      )}
      {combinedOpen && (
        <div ref={dueSection} className="billing-due">
          <CombinedPaymentForm
            caseName={caseData.name}
            clientName={caseData.clientName}
            items={combinedItems}
            owedBefore={dueTogether}
            lineTone={toneOf('combined')}
            onRequested={showCombined}
            onCancel={() => setCombinedOpen(false)}
            onDone={closeCombined}
          />
        </div>
      )}
      {payments && <PaymentStory caseData={caseData} payments={payments} confirmed={!beforeConfirm} ready={billingReady} next={next ?? [...(beforeConfirm ? [] : milestones), ...payments.designFees].find(({ status }) => status === 'pending')} today={today} />}
      {allPayments.some(({ paidAmount }) => paidAmount > 0) && <LookupNote need={invoices} failed="工作室設定沒載入，看不到「複製開發票資料」。" />}
      {awaitingPayment.length >= 2 && (
        <CombinedPaymentReminder key={awaitingPayment.map((m) => m.id).join('-')} caseName={caseData.name} clientName={caseData.clientName} milestones={awaitingPayment} dueTogether={dueTogether} onRecorded={refresh} onOpenChange={(open) => setActiveSend(open ? { kind: 'reminder' } : null)} lineTone={toneOf('reminder')} />
      )}
      {payments && (
        <div ref={plannedDues} className="group stages">
          {!feesLast && designFees}
          {(milestones.length > 0 || caseData.summary.confirmedQuoteTotal > 0) && (
            <section className="stages__part" aria-label="工程款">
              <div className="stages__head">
                <h2>工程款</h2>
                {caseData.summary.confirmedQuoteTotal > 0 && (
                  <Link className="button button--quiet button--small" to={`/cases/${caseData.id}/settlement`}>
                    結算單
                  </Link>
                )}
              </div>
              {milestones.length > 0 && (
              <ol ref={timeline} className="timeline">
                  {milestones.map((milestone, index) => (
                    <MilestoneRow
                      key={milestone.id}
                      caseData={caseData}
                      milestone={milestone}
                      share={shares[index]}
                      breakdown={breakdowns[index]}
                      shareOf={baseLabel}
                      estimatedOn={outlook?.estimates[milestone.id]}
                      opened={findOpen('payment', milestone.id)}
                      onChanged={refresh}
                      onError={setError}
                      onRetention={(months) => paymentsApi.setRetention(milestone.id, months)}
                      onTrigger={(input) => paymentsApi.setMilestoneTrigger(milestone.id, input)}
                      triggerTrades={payments?.triggerTrades ?? []}
                      requesting={locked}
                      sending={sendingOf(milestone)}
                      onRequest={beforeConfirm ? undefined : () => requestOrAsk(milestone)}
                      due={billingReady.includes(milestone)}
                      unpaidBefore={billingReady.includes(milestone) ? earlierUnpaidText(milestones, milestone.id) : ''}
                      plannedDue={billingReady.includes(milestone) || milestone.id === confirmingEarlyId ? planDue(milestone.id) : undefined}
                      rowRef={milestone.id === owed?.id ? owedRow : undefined}
                      owedBefore={owedIndex >= 0 && owedIndex < index ? owed : undefined}
                      offsetHint={overpaymentOffsetHint(milestone, milestones.slice(index + 1))}
                    />
                  ))}
                </ol>
              )}
            </section>
          )}
          {feesLast && designFees}
        </div>
      )}
      {payments && milestones.length === 0 && contractTotal === 0 && (
        <Link className="button button--secondary button--block" to={`/cases/${caseData.id}?tab=quotes`}>
          先開報價，再分工程款
        </Link>
      )}
      {payments && beforeConfirm && (milestones.length > 0 || contractTotal > 0) && (
        <p className="hint">報價還沒確認：金額改了，各期會照比例跟著調整；業主確認後才能請款。</p>
      )}
      {payments && !caseData.acceptedAt && milestones.some(({ status }) => status === 'pending') && (
        <CashGapAsk caseId={caseData.id} basis={payments} terms={quoteTerms} unsaved={!billingStarted && splitTyped} framed onChanged={showInstallments} />
      )}
      {payments && !billingStarted && (milestones.length > 0 || contractTotal > 0) && (
        <details ref={splitForm} id={milestoneSplitAnchor} className="card stack" open={milestones.length === 0}>
          <summary>{milestones.length === 0 ? '設定付款節點' : '調整付款節點'}</summary>
          {finalPayment > 0 ? (
            <button type="button" className="final-payment" aria-pressed={finalChosen} disabled={presetChoice.waiting} onClick={pickFinalPayment}>
              <span>尾款一次請</span>
              <Money amount={finalPayment} />
            </button>
          ) : (
            <p className="hint">依{baseLabel} {formatMoney(contractTotal)} 計算，尾數算在最後一期。</p>
          )}
          <div className="chip-row" role="group" aria-label="常用分期">
            {splitPresets.map((preset) => {
              const active = presetMatches(preset, drafts, contractTotal, quoteTradeItems)
              return (
                <button
                  key={preset.key}
                  type="button"
                  className={active ? 'chip-link chip-link--active' : 'chip-link'}
                  aria-pressed={active}
                  disabled={presetChoice.waiting}
                  onClick={() => pickPreset(preset)}
                >
                  {presetChoice.waiting && pickedPreset?.key === preset.key ? '處理中…' : preset.label}
                </button>
              )
            })}
          </div>
          {presetChoice.failed && (
            <LoadRetryNotice text="報價沒載入，不知道有哪些工種，期別名稱可能對不上。" onRetry={presetChoice.start} skipLabel="照樣套用" onSkip={presetChoice.skip} />
          )}
          {presetHint && (
            <p className="hint" role="status">
              {presetHint}
            </p>
          )}
          {termsWarning && (
            <p className="notice notice--warning" role="status">
              {termsWarning}
            </p>
          )}
          {(finalChosen ? [] : drafts).map((draft, index) => (
            <div className="milestone-split" role="group" aria-label={`第 ${index + 1} 期`} key={draft.key} id={splitRowId(draft.key)}>
              <div className="milestone-split__title">
                <span>
                  第 {index + 1} 期 <span className="muted">{percentText(parseMoney(draft.amount) ?? 0, contractTotal)}</span>
                </span>
                <span className="milestone-split__order">
                  {index > 0 && (
                    <button type="button" className="button button--quiet button--small" aria-label={`第 ${index + 1} 期往上移`} onClick={() => moveDraftUp(index)}>
                      ↑ 上移
                    </button>
                  )}
                  {index < drafts.length - 1 && (
                    <button type="button" className="button button--quiet button--small" aria-label={`在第 ${index + 1} 期後面加一期`} onClick={() => insertDraft(index + 1)}>
                      ＋ 下面加一期
                    </button>
                  )}
                </span>
              </div>
              <label className="field milestone-split__name">
                期別名稱
                <input className="input" aria-label={`第 ${index + 1} 期名稱`} value={draft.name} onChange={(e) => updateDraft(index, { name: e.target.value })} {...splitField.control(`name-${draft.key}`)} />
              </label>
              <ErrorText message={splitField.message(`name-${draft.key}`)} id={splitField.errorId(`name-${draft.key}`)} />
              <label className="field">
                比例 %
                <input
                  className="input"
                  aria-label={`第 ${index + 1} 期比例`}
                  inputMode="decimal"
                  value={draftPercentValue(draft)}
                  onChange={(e) => updateDraftPercent(index, e.target.value)}
                  onBlur={() => updateDraft(index, { percent: undefined })}
                />
              </label>
              <label className="field">
                金額
                <input
                  className="input"
                  aria-label={`第 ${index + 1} 期金額`}
                  inputMode="numeric"
                  value={draft.amount}
                  onChange={(e) => updateDraft(index, { amount: e.target.value, percent: undefined, percentMilli: undefined })}
                  {...splitField.control(`amount-${draft.key}`)}
                />
              </label>
              <button
                type="button"
                className="button button--danger-text button--small field-action"
                aria-label={`刪除第 ${index + 1} 期`}
                disabled={drafts.length <= 1}
                onClick={() => removal.remove(draft, draft.name.trim())}
              >
                刪除
              </button>
              <ErrorText message={splitField.message(`amount-${draft.key}`)} id={splitField.errorId(`amount-${draft.key}`)} />
              {!splitField.message(`amount-${draft.key}`) && <MoneyReading text={draft.amount} />}
            </div>
          ))}
          <UndoNotice removal={removal} />
          {!finalChosen && (
            <>
              <p className={draftTotal === contractTotal ? 'muted' : 'text-warning'}>
                合計 {formatMoney(draftTotal)}／{baseLabel} {formatMoney(contractTotal)}，{differenceText(contractTotal - draftTotal, baseLabel)}
              </p>
              <div className="button-row">
                <button type="button" className="button button--secondary button--small" onClick={() => insertDraft(drafts.length)}>
                  新增一期
                </button>
                {drafts.length > 0 && draftTotal !== contractTotal && balanceTarget >= 0 && (
                  <button type="button" className="button button--secondary button--small" onClick={balanceLastDraft}>
                    差額補到最後一期
                  </button>
                )}
              </div>
            </>
          )}
          {milestoneSave.failed && (
            <LoadRetryNotice text="報價沒載入，不確定分期和報價備註寫的一不一樣，所以還沒儲存。" onRetry={saveOnceTermsKnown} skipLabel="不檢查，照樣儲存" onSkip={milestoneSave.skip} />
          )}
          <ErrorText message={splitError} />
          <button type="button" className="button button--primary" disabled={savingMilestones} aria-busy={savingMilestones} onClick={saveOnceTermsKnown}>
            {savingMilestones ? '處理中…' : '儲存節點'}
          </button>
          {savedDrafts === drafts && !savingMilestones && (
            <div className="row">
              <span role="status">✓ 已儲存付款分期</span>
              {beforeConfirm && quoteInfo.value && (
                <Link className="button button--secondary button--small" to={quotePath(quoteInfo.value.id, caseData.id)}>
                  回第 {quoteInfo.value.version} 版報價
                </Link>
              )}
            </div>
          )}
        </details>
      )}
      {payments && (payments.advances.length > 0 || payments.unbilledAdvances.length > 0) && (
        <Advances
          caseData={caseData}
          advances={payments.advances}
          unbilled={payments.unbilledAdvances}
          findOpen={findOpen}
          requesting={locked}
          planDue={planDue}
          onRequest={requestOrAsk}
          sendingOf={sendingOf}
          onChanged={refresh}
          onError={setError}
        />
      )}
      {milestones.length > 0 && unbilled !== 0 && (
        <p className="notice notice--warning" role="status">
          付款節點合計 {formatMoney(milestoneTotal)}，與合約金額差 {formatMoney(unbilled)}，請與業主確認差額怎麼處理。
        </p>
      )}
      {payments && allPayments.length > 0 && (
        <details className="fold-list">
          <summary>請款說明與設定</summary>
          <div className="payment-rules">
            {hasOutlook && (
              <>
                <label className="checkbox">
                  <input type="checkbox" checked={!outlook.hidden} disabled={savingOutlook} onChange={(e) => void showEstimates(e.target.checked)} />
                  讓業主看到「大約什麼時候請款」
                </label>
                <p className="hint">依排程與工期推算，業主連結只寫到上旬、中旬、下旬。</p>
              </>
            )}
            {!beforeConfirm && combinedBillingWaitText(milestones) !== '' && <p className="hint">{combinedBillingWaitText(milestones)}</p>}
            {milestones.length > 0 && <p className="hint">業主簽認的變更單會自動加到下一期；追減從最後幾期扣除。</p>}
            {payments.designFees.some((fee) => fee.designAgreementId && fee.status === 'pending') && (
              <p className="hint">
                委託單的各期不能在這裡刪除或改金額；要改請到<Link to={`/cases/${caseData.id}?tab=design-agreement`}>設計委託單</Link>改成新版，業主簽名後，還沒請款的各期會換成新版的。
              </p>
            )}
            {payments.extraRevision && (
              <p className="hint">
                委託單包含 {payments.extraRevision.includedRevisions} 次修改，超過的每次加收 {formatMoney(payments.extraRevision.amount)}{payments.extraRevision.tax > 0 && `（含 5% 營業稅 ${formatMoney(payments.extraRevision.tax)}）`}。
              </p>
            )}
            {(payments.advances.length > 0 || payments.unbilledAdvances.length > 0) && <p className="hint">代墊的家電、自選材料不算進合約金額與毛利。</p>}
          </div>
        </details>
      )}
      <StudioGateNotice gate={studioGate} />
      {combinedOpen ? null : confirmingEarly ? (
        <EarlyRequestBar
          milestone={confirmingEarly}
          reason={earlyRequestText(confirmingEarly, today)}
          unpaid={earlierUnpaidText(milestones, confirmingEarly.id)}
          disabled={locked}
          onAnyway={() => requestAnyway(confirmingEarly)}
          onCancel={() => setConfirmingEarlyId(null)}
        />
      ) : justBilled ? (
        <ActionBar status={`${installmentLabel(justBilled)}：${openedLabel(billedLink) || '已請款'}`}>
          <NextDueButton due={billingReady} disabled={locked} onClick={moveOnToNext} />
          <a
            className={`button ${justSent ? 'button--secondary' : 'button--line'}`}
            aria-label={requestLineLabel(justBilled, justSent ? 'secondary' : 'primary')}
            href={lineShareUrl(messageWithLink(paymentMessage(caseData, justBilled, dueTogether), justBilled.shareToken))}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => nothingUnsaved(event) && markLinkSent(justBilled.shareToken)}
          >
            <span className="action-bar__send">
              {justSent ? '再傳一次' : '傳到 LINE'} <small>{unbrokenMoney(paymentShortfall(justBilled))}</small>
            </span>
          </a>
        </ActionBar>
      ) : owedInBar ? (
        <ActionBar status={`${installmentLabel(owed)} 尚差 ${formatMoney(paymentShortfall(owed))}`} statusTone="due">
          <NextDueButton due={billingReady} disabled={locked} onClick={moveOnToNext} />
          <button type="button" className="button button--primary" aria-label={`${owedActionLabel(owed)}：${installmentLabel(owed)}`} onClick={() => owedRow.current?.openPayment()}>
            {owedActionLabel(owed)}
          </button>
        </ActionBar>
      ) : billingReady.length === 1 ? (
        <DueRequestBar
          milestone={billingReady[0]}
          unpaid={earlierUnpaidText(milestones, billingReady[0].id)}
          plannedDue={requestDues[billingReady[0].id]}
          disabled={locked}
          checking={studioGate.checking && checkingId === billingReady[0].id}
          onRequest={() => requestOrAsk(billingReady[0])}
        />
      ) : billingReady.length > 1 ? (
        <ActionBar status={billingReady.map(installmentLabel).join('、')}>
          <button type="button" className="button button--primary" aria-label={`${caseData.name}${combinedRequestLabel(combinedItems)}`} disabled={locked} onClick={() => studioGate.guard(openCombined)}>
            {studioGate.checking ? '處理中…' : combinedRequestLabel(combinedItems)}
          </button>
        </ActionBar>
      ) : null}
    </section>
  )
}

function owedActionLabel(owed: PaymentMilestone): string {
  return owed.transferReports?.length ? '確認匯款回報' : '記錄後續收款'
}

type EarlyRequestBarProps = {
  milestone: PaymentMilestone
  reason: string
  unpaid: string
  disabled: boolean
  onAnyway: () => void
  onCancel: () => void
}

function EarlyRequestBar({ milestone, reason, unpaid, disabled, onAnyway, onCancel }: EarlyRequestBarProps) {
  return (
    <ActionBar
      notice={
        <p className="notice notice--warning action-bar__confirm" role="alert">
          <strong>{installmentLabel(milestone)}</strong> {reason}
          {unpaid && `${unpaid}。`}
        </p>
      }
    >
      <button type="button" className="button button--secondary" onClick={onCancel}>
        先不請款
      </button>
      <button type="button" className="button button--primary" disabled={disabled} onClick={onAnyway}>
        仍要請款 {unbrokenMoney(milestone.amount)}
      </button>
    </ActionBar>
  )
}

type DueRequestBarProps = {
  milestone: PaymentMilestone
  unpaid: string
  plannedDue?: string
  disabled: boolean
  checking: boolean
  onRequest: () => void
}

function DueRequestBar({ milestone, unpaid, plannedDue, disabled, checking, onRequest }: DueRequestBarProps) {
  const status = [unpaid, plannedDue ? `付款期限 ${formatDay(plannedDue)}` : ''].filter(Boolean).join('；')
  return (
    <ActionBar status={status || undefined} statusTone={unpaid ? 'due' : 'done'}>
      <button type="button" className="button button--primary" disabled={disabled} aria-busy={checking} onClick={onRequest}>
        {checking ? '處理中…' : <span className="action-bar__installment"><span>請款：{installmentLabel(milestone)}</span> {unbrokenMoney(milestone.amount)}</span>}
      </button>
    </ActionBar>
  )
}

function NextDueButton({ due, disabled, onClick }: { due: PaymentMilestone[]; disabled: boolean; onClick: () => void }) {
  if (due.length === 0) {
    return null
  }
  return (
    <button type="button" className="button button--secondary action-bar__next" disabled={disabled} onClick={onClick}>
      <span>{due.length === 1 ? `下一期：${installmentLabel(due[0])}` : `還有 ${due.length} 期可以請款`}</span>
    </button>
  )
}

type DesignFeesProps = {
  caseData: Case
  fees: PaymentMilestone[]
  extraRevision?: ExtraRevision
  findOpen: FindOpen
  requesting: boolean
  due: PaymentMilestone[]
  planDue: (id: number) => PlannedDue
  onRequest: (milestone: PaymentMilestone) => void
  sendingOf: (milestone: PaymentMilestone) => RowSending
  onChanged: () => void
  onError: (message: string) => void
}

const designFeeNames = ['丈量費', '設計費訂金', '設計費第二期', '設計費尾款']

function DesignFees({ caseData, fees, extraRevision, findOpen, requesting, due, planDue, onRequest, sendingOf, onChanged, onError }: DesignFeesProps) {
  const [adding, setAdding] = useState(false)
  const [addingRevision, setAddingRevision] = useState(false)
  const [addedRevision, setAddedRevision] = useState('')
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [formError, setFormError] = useState('')
  const { sendOnce, closeForm } = useSendOnce(onChanged)

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    onError('')
    try {
      await action()
      onChanged()
      return true
    } catch (failure) {
      onError(errorMessage(failure))
      return false
    }
  }

  async function addRevision({ number, name: revisionName }: ExtraRevision) {
    setAddingRevision(true)
    if (await run(() => paymentsApi.addExtraRevision(caseData.id, number))) {
      setAddedRevision(revisionName)
    } else {
      onChanged()
    }
    setAddingRevision(false)
  }

  async function store(): Promise<boolean> {
    const parsed = parseMoney(amount)
    if (!name.trim() || parsed === null || parsed <= 0) {
      setFormError('請填寫設計費名稱與金額')
      return false
    }
    setFormError('')
    const added = await run(() => sendOnce((key) => paymentsApi.addDesignFee(caseData.id, { name: name.trim(), amount: parsed }, key)))
    if (added) {
      setAdding(false)
      setName('')
      setAmount('')
    }
    return added
  }

  const nextFee = fees.find((fee) => fee.status === 'pending')
  const usedNames = new Set(fees.map((fee) => fee.name))
  const suggestion = designFeeNames.find((n) => !usedNames.has(n)) ?? ''
  const startAdding = () => {
    setName(suggestion)
    setAdding(true)
  }
  const { form, submit } = useKeepTyping({ value: adding && (amount.trim() !== '' || name !== suggestion), saved: false, what: name.trim() || '設計費', save: store })

  return (
    <section className="stages__part" aria-label="設計費與丈量費">
      <div className="stages__head">
        <h2>
          設計費與丈量費 {fees.length === 0 && <span className="stages__aside">不算進工程合約</span>}
        </h2>
        {fees.length > 0 && !adding && (
          <button
            type="button"
            className="button button--quiet button--small"
            onClick={startAdding}
          >
            新增
          </button>
        )}
      </div>
      {fees.length === 0 && !adding && (
        <div className="stages__body button-row button-row--split">
          <Link className="button button--secondary" to={`/cases/${caseData.id}?tab=design-agreement`}>
            傳設計委託單
          </Link>
          <button type="button" className="button button--secondary" onClick={startAdding}>
            自己新增
          </button>
        </div>
      )}
      {adding && (
        <form ref={form} className="stages__body stack" onSubmit={submit}>
          <div className="grid-2">
            <label className="field">
              <span>名稱</span>
              <input className="input" list="design-fee-names" value={name} onChange={(e) => setName(e.target.value)} />
              <datalist id="design-fee-names">
                {designFeeNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </label>
            <MoneyField label="金額" value={amount} onChange={setAmount} />
          </div>
          <MoneyReading text={amount} />
          <ErrorText message={formError} />
          <div className="button-row button-row--split">
            <button
              type="button"
              className="button button--secondary"
              onClick={() => {
                setAdding(false)
                closeForm()
              }}
            >
              取消
            </button>
            <button type="submit" className="button button--primary">
              新增設計費
            </button>
          </div>
        </form>
      )}
      {fees.length > 0 && (
        <ol className="timeline">
          {fees.map((fee) => (
            <MilestoneRow
              key={fee.id}
              caseData={caseData}
              milestone={fee}
              opened={findOpen('payment', fee.id)}
              onChanged={onChanged}
              onError={onError}
              requesting={requesting}
              sending={sendingOf(fee)}
              onRequest={() => onRequest(fee)}
              due={due.includes(fee)}
              plannedDue={fee.id === nextFee?.id || due.includes(fee) ? planDue(fee.id) : undefined}
              onDelete={fee.designAgreementId ? undefined : deleteThenReload(run, () => paymentsApi.deleteDesignFee(fee.id))}
            />
          ))}
        </ol>
      )}
      {extraRevision && (
        <div className="stages__body stack">
          <button type="button" className="button button--quiet button--small" disabled={addingRevision} onClick={() => void addRevision(extraRevision)}>
            ＋ 加收一次修改 {formatMoney(extraRevision.amount)}
          </button>
          {addedRevision && (
            <p className="muted" role="status">
              已加「{addedRevision}」，可以請款了；加錯可以刪除。
            </p>
          )}
        </div>
      )}
    </section>
  )
}

type AdvancesProps = {
  caseData: Case
  advances: PaymentMilestone[]
  unbilled: Expense[]
  findOpen: FindOpen
  requesting: boolean
  planDue: (id: number) => PlannedDue
  onRequest: (milestone: PaymentMilestone) => void
  sendingOf: (milestone: PaymentMilestone) => RowSending
  onChanged: () => void
  onError: (message: string) => void
}

const advanceName = '代墊款'

function Advances({ caseData, advances, unbilled, findOpen, requesting, planDue, onRequest, sendingOf, onChanged, onError }: AdvancesProps) {
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [name, setName] = useState(advanceName)
  const [busy, setBusy] = useState(false)
  const { form } = useKeepTyping<HTMLDivElement>({ value: [name, [...excluded]], what: '代墊款請款' })
  const chosen = unbilled.filter((expense) => !excluded.has(expense.id))
  const chosenTotal = chosen.reduce((sum, expense) => sum + expense.amount, 0)

  function toggle(id: number) {
    const next = new Set(excluded)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    setExcluded(next)
  }

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      onError('')
      onChanged()
      return true
    } catch (failure) {
      onError(errorMessage(failure))
      return false
    }
  }

  async function bill() {
    setBusy(true)
    if (await run(() => paymentsApi.billAdvances(caseData.id, { name: name.trim(), expenseIds: chosen.map((expense) => expense.id) }))) {
      setExcluded(new Set())
      setName(advanceName)
    }
    setBusy(false)
  }

  return (
    <section className="stack" aria-label="代墊款">
      <h2 className="section-title">代墊款</h2>
      {unbilled.length > 0 && (
        <div ref={form} className="card stack">
          <strong>還沒請款的代墊（{unbilled.length} 筆）</strong>
          <div className="advance-pick">
            {unbilled.map((expense) => (
              <label key={expense.id} className="checkbox">
                <input type="checkbox" checked={!excluded.has(expense.id)} onChange={() => toggle(expense.id)} />
                <span>
                  {[expense.payee, expense.note].filter(Boolean).join(' ')} {formatMoney(expense.amount)}
                  <small className="muted">（{formatNearDate(expense.spentOn)}）</small>
                </span>
              </label>
            ))}
          </div>
          <label className="field">
            <span>請款名稱</span>
            <input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="button" className="button button--primary" disabled={busy || chosen.length === 0} onClick={bill}>
            建立代墊款請款 {formatMoney(chosenTotal)}
          </button>
        </div>
      )}
      {advances.length > 0 && (
        <ol className="group timeline">
          {advances.map((advance) => (
            <MilestoneRow
              key={advance.id}
              caseData={caseData}
              milestone={advance}
              opened={findOpen('payment', advance.id)}
              onChanged={onChanged}
              onError={onError}
              requesting={requesting}
              sending={sendingOf(advance)}
              onRequest={() => onRequest(advance)}
              plannedDue={planDue(advance.id)}
              onDelete={deleteThenReload(run, () => paymentsApi.deleteAdvance(advance.id))}
              details={<AdvanceItemList items={advance.advanceItems ?? []} />}
            />
          ))}
        </ol>
      )}
    </section>
  )
}

type PlannedDue = { dueOn: string; onPlan: (dueOn: string) => void }

type MilestoneRowHandle = { openPayment: () => void }

type RowSending = {
  checking: boolean
  request: SendTone | 'elsewhere'
  reply: SendTone
  justRequested: boolean
  opens: boolean
  actsInBar: boolean
  leads: boolean
  together?: { count: number; onShow: () => void }
  dueTogether: number
  onReply: () => void
  onSent: () => void
}

type RowProps = {
  sending: RowSending
  rowRef?: Ref<MilestoneRowHandle>
  owedBefore?: PaymentMilestone
  offsetHint?: string
  caseData: Case
  milestone: PaymentMilestone
  estimatedOn?: string
  opened: LinkState | undefined
  requesting?: boolean
  onRequest?: () => void
  due?: boolean
  unpaidBefore?: string
  onDelete?: () => Promise<void>
  onRetention?: (months: number) => Promise<unknown>
  onTrigger?: (input: MilestoneTriggerInput) => Promise<unknown>
  triggerTrades?: string[]
  onChanged: () => void
  onError: (message: string) => void
  details?: ReactNode
  share?: string
  breakdown?: string
  shareOf?: string
  plannedDue?: PlannedDue
}

const retentionMonthOptions = Array.from({ length: 24 }, (_, i) => i + 1)
const defaultRetentionMonths = 12

function retentionLabel(milestone: PaymentMilestone): string {
  const months = milestone.retentionMonths ?? 0
  if (milestone.retentionDue) {
    return '保留款可以請款了'
  }
  if (milestone.retentionDueOn) {
    return `保留款，${formatNearDate(milestone.retentionDueOn)} 起可請款`
  }
  return `保留款，驗收後 ${months} 個月可請款`
}

type RetentionProps = {
  milestone: PaymentMilestone
  editing: boolean
  setEditing: (editing: boolean) => void
  onRetention: (months: number) => Promise<unknown>
  onChanged: () => void
  onError: (message: string) => void
}

function RetentionSetting({ milestone, editing, setEditing, onRetention, onChanged, onError }: RetentionProps) {
  const held = milestone.retentionMonths ?? 0
  const [months, setMonths] = useState(held || defaultRetentionMonths)

  async function save(value: number): Promise<boolean> {
    try {
      await onRetention(value)
      setEditing(false)
      onError('')
      onChanged()
      return true
    } catch (failure) {
      onError(errorMessage(failure))
      return false
    }
  }

  const { form } = useKeepTyping<HTMLDivElement>({ value: editing && months !== (held || defaultRetentionMonths), saved: false, what: `${installmentLabel(milestone)}的保留款`, save: () => save(months) })

  if (editing) {
    return (
      <div ref={form} className="stack">
        <label className="field">
          <span>驗收後幾個月可以請這筆保留款</span>
          <select className="input" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
            {retentionMonthOptions.map((n) => (
              <option key={n} value={n}>
                {n} 個月
              </option>
            ))}
          </select>
        </label>
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setEditing(false)}>
            取消
          </button>
          <button type="button" className="button button--primary" onClick={() => save(months)}>
            設為保留款
          </button>
        </div>
        {held > 0 && (
          <button type="button" className="button button--danger-text button--small" onClick={() => save(0)}>
            改回一般款項
          </button>
        )}
      </div>
    )
  }
  if (held === 0) {
    return null
  }
  return (
    <div className="row">
      <span className={milestone.retentionDue ? 'badge badge--attention' : 'muted'}>{retentionLabel(milestone)}</span>
      <button
        type="button"
        className="button button--quiet button--small"
        onClick={() => {
          setMonths(held)
          setEditing(true)
        }}
      >
        修改
      </button>
    </div>
  )
}

type TriggerProps = {
  trigger: MilestoneTrigger | undefined
  trades: string[]
  editing: boolean
  setEditing: (editing: boolean) => void
  onTrigger: (input: MilestoneTriggerInput) => Promise<unknown>
  onChanged: () => void
  onError: (message: string) => void
}

const acceptedChoice = 'accepted'
const tradeTriggerKinds: TradeTriggerKind[] = ['trade_start', 'trade_done']

function tradeChoice(kind: TradeTriggerKind, trade: string): string {
  return `${kind}:${trade}`
}

function triggerChoice(trigger: MilestoneTrigger | undefined): string {
  if (!trigger || trigger.implied || trigger.kind === '' || trigger.kind === 'quote_confirmed' || trigger.kind === 'agreement_signed' || trigger.kind === 'settled') {
    return ''
  }
  return trigger.kind === 'accepted' ? acceptedChoice : tradeChoice(trigger.kind, trigger.trade ?? '')
}

function triggerInput(choice: string): MilestoneTriggerInput {
  if (choice === acceptedChoice) {
    return { kind: 'accepted', trade: '' }
  }
  const kind = tradeTriggerKinds.find((candidate) => choice.startsWith(`${candidate}:`))
  if (kind) {
    return { kind, trade: choice.slice(kind.length + 1) }
  }
  return { kind: '', trade: '' }
}

function TriggerSetting({ trigger, trades, editing, setEditing, onTrigger, onChanged, onError }: TriggerProps) {
  const [choice, setChoice] = useState(triggerChoice(trigger))
  const savedTrade = !trigger?.implied && (trigger?.kind === 'trade_start' || trigger?.kind === 'trade_done') ? trigger.trade : undefined
  const tradeOptions = savedTrade && !trades.includes(savedTrade) ? [...trades, savedTrade] : trades

  async function save(): Promise<boolean> {
    try {
      await onTrigger(triggerInput(choice))
      setEditing(false)
      onError('')
      onChanged()
      return true
    } catch (failure) {
      onError(errorMessage(failure))
      return false
    }
  }

  const { form } = useKeepTyping<HTMLDivElement>({ value: editing && choice !== triggerChoice(trigger), saved: false, what: '請款時機', save })

  if (editing) {
    return (
      <div ref={form} className="stack">
        <label className="field">
          <span>什麼時候可以請這期</span>
          <select className="input" value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">{trigger?.implied ? `不另外設定（${triggerName(trigger)}）` : '不設定，自己決定'}</option>
            {tradeOptions.flatMap((trade) =>
              tradeTriggerKinds.map((kind) => (
                <option key={tradeChoice(kind, trade)} value={tradeChoice(kind, trade)}>
                  {triggerName({ kind, trade })}
                </option>
              )),
            )}
            <option value={acceptedChoice}>驗收完成</option>
          </select>
        </label>
        {trades.length === 0 && <p className="hint">在「排程」排好工種，才能選「某工種進場」或「某工種完工」。</p>}
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setEditing(false)}>
            取消
          </button>
          <button type="button" className="button button--primary" onClick={save}>
            儲存請款時機
          </button>
        </div>
      </div>
    )
  }
  if (!trigger || trigger.kind === '') {
    return null
  }
  return (
    <div className="row milestone-trigger">
      <span className={trigger.ready ? 'badge badge--attention' : 'muted'}>{triggerSettingLabel(trigger)}</span>
      <button
        type="button"
        className="button button--quiet button--small"
        onClick={() => {
          setChoice(triggerChoice(trigger))
          setEditing(true)
        }}
      >
        修改
      </button>
    </div>
  )
}

function MilestoneRow({ sending, caseData, milestone, estimatedOn, opened, requesting = false, onRequest, due = false, unpaidBefore = '', onDelete, onRetention, onTrigger, triggerTrades = [], onChanged, onError, details, share, breakdown, shareOf, rowRef, owedBefore, offsetHint = '', plannedDue }: RowProps) {
  const [paying, setPaying] = useState(false)
  const owedAmount = String(paymentShortfall(milestone) || milestone.amount)
  const [amount, setAmount] = useState(owedAmount)
  const [filledFor, setFilledFor] = useState(owedAmount)
  if (filledFor !== owedAmount) {
    setFilledFor(owedAmount)
    if (!paying) {
      setAmount(owedAmount)
    }
  }
  const [paidOn, setPaidOn] = useState(todayInTaipei())
  const receiptNo = useReceiptNoInput(milestone.receiptNo)
  const { issuesInvoices } = useInvoiceSetting()
  const [method, setMethod] = useState<PaymentMethod>('transfer')
  const [accountLast5, setAccountLast5] = useState('')
  const [editingReceipt, setEditingReceipt] = useState(false)
  const [editingPaymentId, setEditingPaymentId] = useState<number | null>(null)
  const [receiptToken, setReceiptToken] = useState('')
  const [editingRetention, setEditingRetention] = useState(false)
  const [editingTrigger, setEditingTrigger] = useState(false)
  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false)
  const [confirmingWaive, setConfirmingWaive] = useState(false)
  const [fromReport, setFromReport] = useState<TransferReport | null>(null)
  const [dismissing, setDismissing] = useState<number[]>([])
  const [dismissed, setDismissed] = useState<PaymentMilestone | null>(null)
  const canTrigger = onTrigger && milestone.status === 'pending' && !milestone.retentionMonths && !editingRetention
  const row = useRef<HTMLLIElement>(null)
  const receiptForm = useRef<HTMLDivElement>(null)
  const { justRequested } = sending

  useEffect(() => (justRequested && row.current ? revealWhenSettled(row.current) : undefined), [justRequested])

  const typedPayment = [amount, paidOn, receiptNo.value, method, accountLast5]
  const [payError, setPayError] = useState('')
  const [payingFrom, setPayingFrom] = useState(typedPayment)
  const [savingPayment, setSavingPayment] = useState(false)
  const { sendOnce, closeForm } = useSendOnce(onChanged)
  const { form: paymentForm, submit: submitPayment } = useKeepTyping<HTMLDivElement>({ value: paying ? typedPayment : payingFrom, saved: payingFrom, what: `${installmentLabel(milestone)}的收款`, save: handlePaid })

  function startPaying(filled: { amount?: string; paidOn?: string; accountLast5?: string } = {}) {
    const next = { amount, paidOn: todayInTaipei(), accountLast5, ...filled }
    setAmount(next.amount)
    setPaidOn(next.paidOn)
    setMethod('transfer')
    setAccountLast5(next.accountLast5)
    setPayingFrom([next.amount, next.paidOn, receiptNo.value, 'transfer', next.accountLast5])
    setPaying(true)
  }

  async function handlePaid(): Promise<boolean> {
    const read = readPayment({ amount, paidOn, receiptNo: receiptNo.normalized, method, accountLast5 })
    if ('error' in read) {
      setPayError(read.error)
      return false
    }
    const { input } = read
    let paid: PaymentMilestone
    setSavingPayment(true)
    try {
      paid = await sendOnce((key) => (fromReport ? paymentsApi.recordTransferReport(fromReport.id, input, key) : paymentsApi.markPaid(milestone.id, input, key)))
    } catch (failure) {
      setPayError(errorMessage(failure))
      return false
    } finally {
      setSavingPayment(false)
    }
    setPayError('')
    setPaying(false)
    setFromReport(null)
    setMethod('transfer')
    setAccountLast5('')
    setAmount(String(paymentShortfall(paid) || paid.amount))
    await openReceipt(paid)
    onChanged()
    return true
  }

  function confirmReport(report: TransferReport) {
    setFromReport(report)
    startPaying({ amount: String(report.amount), paidOn: report.transferredOn, accountLast5: report.accountLast5 })
  }

  function cancelPaying() {
    setPaying(false)
    setPayError('')
    setFromReport(null)
    setAmount(owedAmount)
    setMethod('transfer')
    setAccountLast5('')
    closeForm()
  }

  const stopDismissing = (id: number) => setDismissing((current) => current.filter((other) => other !== id))

  async function dismissReport(report: TransferReport, reason: string) {
    try {
      setDismissed(await paymentsApi.dismissTransferReport(report.id, reason))
      stopDismissing(report.id)
      sending.onReply()
      onError('')
      onChanged()
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  async function handleWaive() {
    try {
      await paymentsApi.waiveShortfall(milestone.id)
      setConfirmingWaive(false)
      onError('')
      onChanged()
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  async function recordReminder() {
    try {
      await paymentsApi.recordPaymentReminder(milestone.id)
      onError('')
      onChanged()
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  function shareRequest() {
    sending.onSent()
    if (milestone.status === 'overdue') {
      void recordReminder()
    }
  }

  async function handleDue(dueOn: string): Promise<boolean> {
    try {
      await paymentsApi.setPaymentDue(milestone.id, dueOn)
      onError('')
      onChanged()
      return true
    } catch (failure) {
      onError(errorMessage(failure))
      return false
    }
  }

  async function handleWithdraw() {
    try {
      await paymentsApi.withdrawPaymentRequest(milestone.id)
      setConfirmingWithdraw(false)
      onError('')
      onChanged()
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  async function handleReceiptNo(): Promise<boolean> {
    try {
      await paymentsApi.setReceiptNo(milestone.id, receiptNo.normalized)
      setEditingReceipt(false)
      onChanged()
      return true
    } catch (failure) {
      onError(errorMessage(failure))
      return false
    }
  }

  useUnsavedEdit({ dirty: editingReceipt && receiptNo.normalized !== milestone.receiptNo, what: `${installmentLabel(milestone)}的發票／收據號碼`, save: handleReceiptNo, element: receiptForm })

  async function openReceipt(paid: PaymentMilestone) {
    try {
      const linked = paid.shareToken ? paid : await paymentsApi.receiptLink(paid.id)
      setReceiptToken(linked.shareToken)
      sending.onReply()
      onError('')
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  const settled = milestone.status === 'paid'
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  const linked = hash === `#${installmentAnchor(milestone.id)}`
  const opensItself = sending.opens || linked
  const [open, setOpen] = useState(opensItself)
  const [openedItself, setOpenedItself] = useState(opensItself)
  if (opensItself !== openedItself) {
    setOpenedItself(opensItself)
    setOpen(open || opensItself)
  }
  const close = useGuardedClose(row, () => {
    cancelPaying()
    setEditingReceipt(false)
    setEditingPaymentId(null)
    setEditingRetention(false)
    setEditingTrigger(false)
    setOpen(false)
  })

  const message = paymentMessage(caseData, milestone, sending.dueTogether)
  const awaiting = milestone.status === 'requested' || milestone.status === 'partial' || milestone.status === 'overdue'
  const received = milestone.paidAmount > 0
  const shortfall = paymentShortfall(milestone)
  const balanceText = paymentBalanceText(milestone)
  const payments = milestone.payments ?? []
  const reports = milestone.status === 'paid' ? [] : (milestone.transferReports ?? [])

  const today = todayInTaipei()
  const asked = milestone.status !== 'pending'
  const facts = [
    share && !milestone.adjustments?.length && `${shareOf} ${share}`,
    milestone.paidAt && payments.length === 0 && `${formatNearDate(milestone.paidAt)} 收 ${formatMoney(milestone.paidAmount)}`,
    !milestone.paidAt && milestone.requestedAt && `${formatNearDate(milestone.requestedAt)} 請款`,
    !milestone.requestedAt && milestone.withdrawnAt && `${formatNearDate(milestone.withdrawnAt)} 撤回請款`,
    !asked && !due && estimatedOn && `${roughTime(estimatedOn, today)}請款`,
    due && (!onTrigger || milestone.retentionDue) && metConditionText(milestone),
    asked && milestone.trigger?.kind && `請款時機：${triggerName(milestone.trigger)}`,
    asked && (milestone.retentionMonths ?? 0) > 0 && `保留款（驗收後 ${milestone.retentionMonths} 個月）`,
    awaiting && !['unsent', 'sent'].includes(sendPhase(opened)) && openedLabel(opened),
    awaiting && milestone.lastRemindedAt && remindedText(milestone),
    settled && (milestone.shareToken || receiptToken) && receiptOpenedLabel(opened, milestone),
  ].filter((fact): fact is string => Boolean(fact))
  const early = owedBefore !== undefined && milestone.status === 'pending'

  const pending = milestone.status === 'pending'
  const { menu, confirm } = useRowMenu({
    subject: installmentLabel(milestone),
    actions: [
      ...(canTrigger && !milestone.trigger?.kind ? [{ label: '設定請款時機', onSelect: () => setEditingTrigger(true) }] : []),
      ...(onRetention && pending && !milestone.retentionMonths ? [{ label: '設為保留款', onSelect: () => setEditingRetention(true) }] : []),
      ...(received && shortfall > 0 ? [{ label: '差額折讓／不再收', onSelect: () => setConfirmingWaive(true) }] : []),
      ...(awaiting && reports.length === 0 && hasGreeting(message) ? [{ label: '改我的口氣', onSelect: () => void navigate(`/studio/wording?return=${encodeURIComponent(pathname + search + hash)}`) }] : []),
      ...(awaiting && !received && reports.length === 0 ? [{ label: '撤回請款', danger: true, onSelect: () => setConfirmingWithdraw(true) }] : []),
    ],
    bare: true,
    remove: onDelete && pending ? { label: `${installmentLabel(milestone)} ${formatMoney(milestone.amount)}`, onDelete } : undefined,
  })

  const recordButton = reports.length > 0 ? (
    <button type="button" className="button button--quiet button--small" onClick={() => startPaying()}>
      其他金額或方式
    </button>
  ) : received && sending.actsInBar ? null : (
    <button type="button" className={`button ${awaiting ? (sending.leads ? 'button--primary' : 'button--secondary') : 'button--quiet button--small'}`} onClick={() => startPaying()}>
      {received ? '記錄後續收款' : early ? '這期提前收款' : '記錄收款'}
    </button>
  )
  const idle = !settled && !paying && !editingRetention && !editingTrigger && !confirmingWithdraw && !confirmingWaive
  const foot = idle && (
    <div className="stage-foot">
      {onRequest && pending && !sending.actsInBar && (
        <button type="button" className="button button--secondary" aria-label={`請款這期：${installmentLabel(milestone)}`} disabled={requesting} aria-busy={sending.checking} onClick={onRequest}>
          {sending.checking ? '處理中…' : '請款這期'}
        </button>
      )}
      {recordButton}
      {menu}
    </div>
  )
  const act = (
    <>
      {milestone.shareToken && awaiting && !receiptToken && !dismissed?.dismissedReport ? (
        <RequestTools
          token={milestone.shareToken}
          message={message}
          lineTone={sending.request}
          lineLabel={requestLineLabel(milestone, sending.request === 'primary' || (sendPhase(opened) === 'unsent' && milestone.status !== 'overdue') ? 'primary' : 'secondary')}
          onShared={shareRequest}
          sentAt={opened?.sentAt}
          undoable={sendPhase(opened) === 'sent'}
          together={sending.together}
        >
          {foot}
        </RequestTools>
      ) : (
        foot
      )}
      {confirm}
      {confirmingWaive && (
        <div className="stack">
          <p className="notice notice--warning">差額 {formatMoney(shortfall)} 不再向業主收取，這一期會結清並記為折讓。</p>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={() => setConfirmingWaive(false)}>
              繼續收
            </button>
            <button type="button" className="button button--primary" onClick={handleWaive}>
              確定折讓
            </button>
          </div>
        </div>
      )}
      {confirmingWithdraw && (
        <div className="stack">
          <p className="notice notice--warning">撤回後業主的請款連結會失效，打開時顯示「此請款已撤回」。</p>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={() => setConfirmingWithdraw(false)}>
              不撤回
            </button>
            <button type="button" className="button button--danger" onClick={handleWithdraw}>
              確定撤回
            </button>
          </div>
        </div>
      )}
      {paying && (
        <div className="stack" ref={paymentForm} tabIndex={-1} role="group" aria-label={`${installmentLabel(milestone)}收款`}>
          {owedBefore && !fromReport && (
            <p className="notice notice--warning">
              「{installmentLabel(owedBefore)}」還差 {formatMoney(paymentShortfall(owedBefore))}。這筆如果是補那一期，請取消，改到那一期按「記錄後續收款」。
            </p>
          )}
          {fromReport && (
            <p className="notice notice--warning" role="status">
              {checkBankText(fromReport)}
            </p>
          )}
          <div className="grid-2">
            <MoneyField label="金額" value={amount} onChange={setAmount} />
            <label className="field">
              <span>收款日</span>
              <input className="input" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </label>
          </div>
          <MoneyReading text={amount} />
          <PaymentMethodFields method={method} accountLast5={accountLast5} onMethod={setMethod} onAccountLast5={setAccountLast5} />
          <label className="field">
            <span>發票／收據號碼（選填）</span>
            <input className="input" placeholder="之後也能補，例：AB-12345678" {...receiptNo.inputProps} />
          </label>
          {receiptNo.hint && <p className="hint">{receiptNo.hint}</p>}
          <ErrorText message={payError} />
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" disabled={savingPayment} onClick={cancelPaying}>
              取消
            </button>
            <button type="button" className="button button--primary" disabled={savingPayment} onClick={submitPayment}>
              確認收款
            </button>
          </div>
        </div>
      )}
    </>
  )

  useImperativeHandle(rowRef, () => ({
    openPayment() {
      flushSync(() => {
        setOpen(true)
        if (!paying) {
          setConfirmingWaive(false)
          if (reports.length > 0 && !sharesTransfer(reports[0])) {
            confirmReport(reports[0])
          } else if (reports.length === 0) {
            startPaying({ amount: String(shortfall) })
          }
        }
      })
      if (reports.length > 0 && sharesTransfer(reports[0])) {
        revealTransferBatch(reports[0])
        return
      }
      revealField(paymentForm.current)
    },
  }))

  return (
    <li ref={row} id={installmentAnchor(milestone.id)} className={`timeline__step timeline__step--${milestone.status}${due || reports.length > 0 ? ' timeline__step--due' : ''}`}>
      <InstallmentFoldHead
        milestone={milestone}
        open={open}
        due={due}
        today={today}
        phase={sendPhase(opened)}
        note={onRequest || !breakdown ? whenBillableText(milestone, estimatedOn, today) : `${breakdown}・${whenBillableText(milestone, estimatedOn, today)}`}
        missingInvoice={issuesInvoices && payments.some((payment) => !payment.receiptNo && !payment.invoiceNotNeeded)}
        onToggle={() => (open ? close() : setOpen(true))}
      />
      {open && (
        <div className="group__item">
          {unpaidBefore && <small className="billing-ready__unpaid">{unpaidBefore}</small>}
          {balanceText && <span className={milestone.status === 'paid' ? 'muted' : 'text-warning'}>{balanceText}</span>}
          {offsetHint && <p className="hint">{offsetHint}</p>}
          {payments.length > 0 && (
            <ul className="payment-history" aria-label="收款紀錄">
              {payments.map((payment) =>
                editingPaymentId === payment.id ? (
                  <li key={payment.id}>
                    <PaymentRecordEditor
                      milestone={milestone}
                      payment={payment}
                      onCancel={() => setEditingPaymentId(null)}
                      onError={onError}
                      onSaved={() => {
                        setEditingPaymentId(null)
                        onChanged()
                      }}
                    />
                  </li>
                ) : (
                  <li key={payment.id} className="payment-history__row">
                    <span className="muted">
                      {formatNearDate(payment.paidOn)} 收 {formatMoney(payment.amount)}
                      {payment.receiptNo && `（${payment.receiptNo}）`}
                      {`・${paymentMethodText(payment) || '未記錄付款方式'}`}
                      {!payment.receiptNo && payment.invoiceNotNeeded && '・不用開發票'}
                    </span>
                    {issuesInvoices && !payment.receiptNo && !payment.invoiceNotNeeded && (
                      <CopyInvoiceDetails
                        payment={`${formatDate(payment.paidOn)} 這筆收款`}
                        text={invoiceCopyText({ info: caseData.invoiceInfo, clientName: caseData.clientName, kind: milestone.kind, name: milestone.name, amount: payment.amount })}
                      />
                    )}
                    {editingPaymentId === null && !paying && (
                      <button
                        type="button"
                        className="button button--quiet button--small"
                        aria-label={`修改 ${formatDate(payment.paidOn)} 這筆收款`}
                        onClick={() => setEditingPaymentId(payment.id)}
                      >
                        修改
                      </button>
                    )}
                  </li>
                ),
              )}
            </ul>
          )}
          {(milestone.deletedPayments ?? []).length > 0 && <DeletedPayments payments={milestone.deletedPayments ?? []} />}
          {reports
            .filter((report) => !paying || dismissing.includes(report.id))
            .map((report) =>
              sharesTransfer(report) ? (
                <BatchedReport key={report.id} report={report} />
              ) : dismissing.includes(report.id) ? (
                <DismissReportForm
                  key={report.id}
                  report={report}
                  onCancel={() => stopDismissing(report.id)}
                  onDismiss={(reason) => dismissReport(report, reason)}
                />
              ) : (
                <div key={report.id} className="transfer-report stack" role="group" aria-label="業主匯款回報">
                  <strong>{transferReportSummary(report)}</strong>
                  <span className="muted">
                    匯款日 {formatDay(report.transferredOn)}
                    {report.note && `・${report.note}`}
                  </span>
                  {report.photoId && <PhotoLinks ids={[report.photoId]} srcFor={photoUrl} alt="業主附的轉帳截圖" />}
                  <div className="button-row">
                    <button type="button" className={`button ${sending.leads ? 'button--primary' : 'button--secondary'}`} onClick={() => confirmReport(report)}>
                      確認收款
                    </button>
                    <button type="button" className="button button--danger-text button--small" onClick={() => setDismissing([...dismissing, report.id])}>
                      回報有誤，刪除
                    </button>
                  </div>
                </div>
              ),
            )}
          {dismissed?.dismissedReport && dismissed.shareToken && (
            <div className="stack">
              <ShareActions
                reveal
                token={dismissed.shareToken}
                message={dismissedReportMessage(caseData, dismissed, dismissed.dismissedReport)}
                title="回報已刪除，傳 LINE 告訴業主"
                lineTone={sending.reply}
                lineLabel={`傳到 LINE：${installmentLabel(milestone)}回報的 ${formatMoney(dismissed.dismissedReport.amount)}`}
              />
              <button type="button" className="button button--quiet button--small" onClick={() => setDismissed(null)}>
                不用通知
              </button>
            </div>
          )}
          {!pending && act}
          {onRetention && milestone.status === 'pending' && !paying && (
            <RetentionSetting
              milestone={milestone}
              editing={editingRetention}
              setEditing={setEditingRetention}
              onRetention={onRetention}
              onChanged={onChanged}
              onError={onError}
            />
          )}
          {onTrigger && canTrigger && !paying && (
            <TriggerSetting
              trigger={milestone.trigger}
              trades={triggerTrades}
              editing={editingTrigger}
              setEditing={setEditingTrigger}
              onTrigger={onTrigger}
              onChanged={onChanged}
              onError={onError}
            />
          )}
          {awaiting && milestone.dueOn && !paying && (
            <PaymentDueEditor
              name={installmentLabel(milestone)}
              text={`付款期限 ${formatDay(milestone.dueOn)}`}
              dueOn={milestone.dueOn}
              note={milestone.dueChangedFrom && `原訂 ${formatDay(milestone.dueChangedFrom)}。業主的連結會寫出新舊期限，記得再傳一次 LINE 讓業主知道。`}
              onSave={handleDue}
            />
          )}
          {plannedDue && milestone.status === 'pending' && !paying && (
            <PaymentDueEditor
              name={installmentLabel(milestone)}
              text={plannedDueText(plannedDue.dueOn, today)}
              dueOn={plannedDue.dueOn || defaultPaymentDue(today)}
              onSave={(dueOn) => {
                plannedDue.onPlan(dueOn)
                return true
              }}
            />
          )}
          {received && !editingReceipt && (
            <div className="row">
              <span className="muted">{milestone.receiptNo ? `發票／收據 ${milestone.receiptNo}` : '還沒填發票／收據號碼'}</span>
              <button type="button" className="button button--quiet button--small" onClick={() => setEditingReceipt(true)}>
                {milestone.receiptNo ? '修改' : '填號碼'}
              </button>
            </div>
          )}
          {editingReceipt && (
            <div ref={receiptForm} className="stack">
              <input className="input" aria-label="發票／收據號碼" {...receiptNo.inputProps} placeholder="例：AB-12345678" />
              {receiptNo.hint && <p className="hint">{receiptNo.hint}</p>}
              <div className="button-row button-row--split">
                <button type="button" className="button button--secondary" onClick={() => setEditingReceipt(false)}>
                  取消
                </button>
                <button type="button" className="button button--primary" onClick={handleReceiptNo}>
                  儲存號碼
                </button>
              </div>
            </div>
          )}
          {received && !receiptToken && !editingReceipt && (
            <div className="button-row">
              <button type="button" className="button button--secondary button--small" onClick={() => openReceipt(milestone)}>
                傳收據給業主
              </button>
            </div>
          )}
          {received && receiptToken && (
            <ShareActions reveal token={receiptToken} message={receiptMessage(caseData, milestone, sending.dueTogether)} title="收款收據連結，傳給業主" previewLabel="預覽收據" lineTone={sending.reply} lineLabel={`傳收據到 LINE：${installmentLabel(milestone)} ${formatMoney(latestPayment(milestone)?.amount ?? milestone.paidAmount)}`} />
          )}
          <InstallmentSum amount={milestone.amount} share={share ?? ''} adjustments={milestone.adjustments} />
          {details}
          {facts.length > 0 && (
            <p className="stage-facts">
              {facts.map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
            </p>
          )}
          {pending && act}
        </div>
      )}
    </li>
  )
}

export default PaymentsTab
