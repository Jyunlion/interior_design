import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import SignatureImage from '../components/SignatureImage.tsx'
import type { CatalogItem, Estimate, LeftOutItem, Measurement, Payments, Quote } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import DocumentQuestions from '../components/case/DocumentQuestions.tsx'
import ErrorText from '../components/ErrorText.tsx'
import MoneyReading from '../components/MoneyReading.tsx'
import ItemsTable from '../components/ItemsTable.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import LineItemsEditor, { type LineItemsEditorHandle } from '../components/LineItemsEditor.tsx'
import Money from '../components/Money.tsx'
import QuoteBarStatus from '../components/QuoteBarStatus.tsx'
import QuoteBudget from '../components/QuoteBudget.tsx'
import QuoteDesignCredit from '../components/QuoteDesignCredit.tsx'
import QuoteEstimate from '../components/QuoteEstimate.tsx'
import CashGapAsk from '../components/cash/CashGapAsk.tsx'
import CrewPricePanel from '../components/CrewPricePanel.tsx'
import QuoteMargin from '../components/QuoteMargin.tsx'
import { ReplacedQuoteNotice, ReviseSentQuote, UnsentVersionNotice } from '../components/QuoteNextVersion.tsx'
import QuoteMilestones from '../components/QuoteMilestones.tsx'
import ListQuoteImport from '../components/ListQuoteImport.tsx'
import ListQuoteNotice from '../components/ListQuoteNotice.tsx'
import MissingItems from '../components/MissingItems.tsx'
import QuoteCostMarkup from '../components/QuoteCostMarkup.tsx'
import QuotePriceAdjust from '../components/QuotePriceAdjust.tsx'
import MilestoneGateNotice from '../components/MilestoneGateNotice.tsx'
import DesignCreditGateNotice from '../components/DesignCreditGateNotice.tsx'
import QuoteEstimateNote from '../components/QuoteEstimateNote.tsx'
import EstimateGateNotice from '../components/EstimateGateNotice.tsx'
import ExclusionGateNotice from '../components/ExclusionGateNotice.tsx'
import LeftOutGateNotice from '../components/LeftOutGateNotice.tsx'
import QuoteExclusions from '../components/QuoteExclusions.tsx'
import QuoteLeftOut from '../components/share/QuoteLeftOut.tsx'
import QuoteSpaceGaps from '../components/QuoteSpaceGaps.tsx'
import DefaultUnitNotice from '../components/DefaultUnitNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import RestoredDraftNotice from '../components/RestoredDraftNotice.tsx'
import QuoteTrialLink from '../components/QuoteTrialLink.tsx'
import QuoteTerms from '../components/QuoteTerms.tsx'
import QuoteValidity from '../components/QuoteValidity.tsx'
import QuoteVersionDiff from '../components/QuoteVersionDiff.tsx'
import SentDesignCreditNote from '../components/SentDesignCreditNote.tsx'
import SentShareCard from '../components/SentShareCard.tsx'
import NoticeStack from '../components/sheet/NoticeStack.tsx'
import StudioGateNotice from '../components/StudioGateNotice.tsx'
import NeedsGateNotice from '../components/NeedsGateNotice.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import TakenBackNotice from '../components/TakenBackNotice.tsx'
import WaitingQuestions from '../components/WaitingQuestions.tsx'
import WithdrawSent from '../components/WithdrawSent.tsx'
import { caseTabBack, keepAgenda } from '../lib/agendaPath.ts'
import { quoteMessage } from '../lib/clientMessages.ts'
import { areaCheckFor, areaCheckNotice, needsAreaCheck } from '../lib/areaCheck.ts'
import { agreedDesignCredit, designCreditStale, doubleCreditWarning } from '../lib/designCredit.ts'
import { compareWithEstimate, estimateSeenBefore, estimateToCompare } from '../lib/estimateCompare.ts'
import { filledExclusions, maxExclusions, withExclusions } from '../lib/exclusions.ts'
import { confirmLeftOut, pendingLines, wordingConflicts } from '../lib/leftOut.ts'
import { estimateExplanation } from '../lib/estimateExplanation.ts'
import { formatDateTime, formatShortDateTime, moneyExample, parseMoney, unbrokenMoney } from '../lib/format.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import { messageWithLink } from '../lib/share.ts'
import { draftAmount, itemsWithoutQuantity, toDraftItems, toLineItems, unpricedItems, withKeysOf, type DraftItem } from '../lib/items.ts'
import { wrongCells, wrongCellsMessage } from '../lib/itemIssues.ts'
import type { SaveState } from '../lib/saveStatus.ts'
import { clearLocalQuote, loadLocalQuote, saveLocalQuote } from '../lib/localDrafts.ts'
import { lightQuote } from '../lib/lightQuote.ts'
import { doorQuote } from '../lib/doorQuote.ts'
import { airconQuote } from '../lib/airconQuote.ts'
import { cabinetQuote } from '../lib/cabinetQuote.ts'
import { spaceBackPath } from '../lib/spacePaths.ts'
import { surfaceQuote } from '../lib/surfaceQuote.ts'
import { outletQuote } from '../lib/outletQuote.ts'
import { markupLines } from '../lib/costMarkup.ts'
import { draftTrades } from '../lib/priceAdjust.ts'
import { useListedForQuote } from '../lib/useListedForQuote.ts'
import { useMissingItems } from '../lib/useMissingItems.ts'
import { useLatestCallback } from '../lib/useLatestCallback.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useSaveKey } from '../lib/useSaveKey.ts'
import { useSingleRun } from '../lib/useSingleRun.ts'
import { isWideScreen } from '../lib/useWideScreen.ts'
import { allLoaded, useWhenLoaded } from '../lib/useWhenLoaded.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import { useNeedsGate } from '../lib/useNeedsGate.ts'
import { useNeedSpaces } from '../lib/useNeedSpaces.ts'
import { prefetchQuoteCase } from '../lib/casePrefetch.ts'
import { quoteCaseHint, quotePath } from '../lib/quoteLinks.ts'
import { quoteTrialPath } from '../lib/quoteTrialPath.ts'
import { quoteGapText } from '../lib/moneyLineState.ts'
import { overLimitText, overLimitUnlessBudget } from '../lib/clientLimit.ts'
import { separateDesignFeeNote } from '../lib/budgetGap.ts'
import { formatValidUntil } from '../lib/quoteValidity.ts'
import { renamedStepsText, splitByPercents, stepsForQuoteTrades, type SplitPreset } from '../lib/milestoneSplit.ts'
import { revealField } from '../lib/reveal.ts'
import { applyCatalogMatch } from '../lib/defaultUnit.ts'
import { BUSINESS_TAX_PERCENT, quoteAmounts } from '../lib/tax.ts'
import { useQuoteNote } from '../lib/useQuoteNote.ts'
import { useDefaultUnitGuard } from '../lib/useDefaultUnitGuard.ts'
import '../styles/quote-desk.css'
import { casePageApi } from '../api/casePage.ts'
import { casesApi } from '../api/cases.ts'
import { quotesApi } from '../api/quotes.ts'
import { paymentsApi } from '../api/payments.ts'
import { quoteXlsxUrl } from '../api/exportUrls.ts'
import { signatureUrl } from '../api/fileUrls.ts'
import { errorMessage } from '../api/request.ts'
import { useLinkOpens } from '../lib/useLinkOpens.ts'

const noEstimates: Estimate[] = []

function discountText(amount: number): string {
  return amount > 0 ? String(amount) : ''
}

function shownAmounts(quote: Quote, drafts: DraftItem[], discount: string, taxRate: number, agreedCredit: number) {
  if (quote.status !== 'draft') {
    return { discount: quote.discount, designCredit: quote.designCredit ?? 0, tax: quote.tax ?? 0, total: quote.total }
  }
  const subtotal = drafts.reduce((sum, draft) => sum + draftAmount(draft), 0)
  return quoteAmounts(subtotal, parseMoney(discount) ?? 0, taxRate, agreedCredit)
}

function breakdownText(drafts: DraftItem[], { discount, designCredit, tax, total }: ReturnType<typeof shownAmounts>): string {
  const subtotal = drafts.reduce((sum, draft) => sum + draftAmount(draft), 0)
  if (subtotal === total) {
    return ''
  }
  return [`項目合計 ${unbrokenMoney(subtotal)}`, discount > 0 && `折讓 ${unbrokenMoney(-discount)}`, designCredit > 0 && `設計費折抵 ${unbrokenMoney(-designCredit)}`, tax > 0 && `營業稅 ${unbrokenMoney(tax)}`].filter(Boolean).join('・')
}

function knownMilestones(payments: Payments | null): Payments['milestones'] | null {
  return payments && Array.isArray(payments.milestones) ? payments.milestones : null
}

function noticeOnArrival(state: unknown): string {
  return typeof state === 'object' && state !== null && 'quoteNotice' in state && typeof state.quoteNotice === 'string' ? state.quoteNotice : ''
}

function QuotePage() {
  const quoteId = Number(useParams().quoteId)
  return <QuoteScreen key={quoteId} quoteId={quoteId} />
}

function QuoteScreen({ quoteId }: { quoteId: number }) {
  const navigate = useNavigate()
  const arrivedWith: unknown = useLocation().state
  const [params] = useSearchParams()
  const caseHint = quoteCaseHint(params.get('case'))
  const studioGate = useStudioGate('contact')
  const [quote, setQuote] = useState<Quote | null>(null)
  const needsGate = useNeedsGate(quote?.caseId ?? 0)
  const needSpaces = useNeedSpaces(quote?.caseId ?? 0, quote?.status === 'draft')
  const caseId = quote?.caseId
  const caseInfo = useLoaded(caseId ? `case:${caseId}` : null, () => casePageApi.getCase(caseId ?? 0))
  const caseData = caseInfo.value
  const [drafts, setDrafts] = useState<DraftItem[]>([])
  const [terms, setTerms] = useState('')
  const [exclusions, setExclusions] = useState<string[]>([])
  const [leftOut, setLeftOut] = useState<LeftOutItem[]>([])
  const [exclusionPrompt, setExclusionPrompt] = useState(false)
  const [leftOutPrompt, setLeftOutPrompt] = useState(false)
  const exclusionBox = useRef<HTMLDivElement>(null)
  const [discount, setDiscount] = useState('')
  const [taxRate, setTaxRate] = useState(0)
  const [creditApplied, setCreditApplied] = useState(false)
  const [creditPrompt, setCreditPrompt] = useState(false)
  const estimatesInfo = useLoaded(caseId ? `estimates:${caseId}` : null, () => casePageApi.listEstimates(caseId ?? 0).then((listed) => listed.estimates ?? []))
  const estimates = estimatesInfo.value ?? noEstimates
  const [estimatePrompt, setEstimatePrompt] = useState(false)
  const estimateBox = useRef<HTMLDivElement>(null)
  const [dirty, setDirty] = useState(false)
  const [edited, setEdited] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>({ phase: 'idle' })
  const [stashedAt, setStashedAt] = useState<Date | null>(null)
  const [restoredAt, setRestoredAt] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(() => noticeOnArrival(arrivedWith))
  const [areaChange, setAreaChange] = useState<Quote['areaCheck']>(null)
  const areaCheck = useMemo(() => (caseData ? areaCheckFor(areaChange, caseData.areaPing) : null), [areaChange, caseData])
  const [spaces, setSpaces] = useState<Measurement[]>([])
  const findOpen = useLinkOpens(quote?.caseId ?? 0)
  const editor = useRef<LineItemsEditorHandle>(null)
  const discountInput = useRef<HTMLInputElement>(null)
  const [deskNote, setDeskNote] = useState<HTMLElement | null>(null)
  const pricing = quote?.status === 'draft' || quote?.status === 'sent'
  const paymentsInfo = useLoaded(caseId && pricing ? `payments:${caseId}` : null, () => casePageApi.listPayments(caseId ?? 0))
  const payments = paymentsInfo.value
  const [barAdd, setBarAdd] = useState<HTMLElement | null>(null)
  const typed = useRef(0)
  const sending = useSingleRun()
  const revising = useSingleRun()
  const [sendTaps, setSendTaps] = useState(0)
  const noteBox = useRef<HTMLDivElement>(null)
  const [takenBack, setTakenBack] = useState(false)
  const [askingPrices, setAskingPrices] = useState(false)
  const [itemsKept, setItemsKept] = useState(false)
  const excelLink = useRef<HTMLAnchorElement>(null)
  const savedForExcel = useRef(false)
  const [settingMilestones, setSettingMilestones] = useState(false)
  const [milestoneNote, setMilestoneNote] = useState('')
  const [milestonePrompt, setMilestonePrompt] = useState(false)
  const milestonePresets = useRef<HTMLDivElement>(null)
  const unitGuard = useDefaultUnitGuard()
  const draftCaseId = quote?.status === 'draft' ? quote.caseId : 0
  const outletsListed = useListedForQuote(outletQuote, draftCaseId)
  const cabinetsListed = useListedForQuote(cabinetQuote, draftCaseId)
  const lightsListed = useListedForQuote(lightQuote, draftCaseId)
  const doorsListed = useListedForQuote(doorQuote, draftCaseId)
  const airconsListed = useListedForQuote(airconQuote, draftCaseId)
  const surfacesListed = useListedForQuote(surfaceQuote, draftCaseId)
  const lists = [
    { list: outletQuote, listed: outletsListed },
    { list: lightQuote, listed: lightsListed },
    { list: doorQuote, listed: doorsListed },
    { list: airconQuote, listed: airconsListed },
    { list: cabinetQuote, listed: cabinetsListed },
    { list: surfaceQuote, listed: surfacesListed },
  ]
  const [waitingQuestions, setWaitingQuestions] = useState(0)
  const [adjusting, setAdjusting] = useState(false)
  const [markingUp, setMarkingUp] = useState(false)
  const missingItems = useMissingItems(quote?.status === 'draft' ? quote.id : 0, drafts, leftOut)

  useEffect(() => {
    if (caseHint) {
      prefetchQuoteCase(caseHint)
    }
    quotesApi
      .getQuote(quoteId)
      .then((loaded) => {
        setQuote(loaded)
        setItemsKept(loaded.items.length > 0)
        const local = loadLocalQuote(loaded)
        if (local) {
          setDrafts(local.drafts)
          setTerms(local.terms)
          setExclusions(local.exclusions ?? loaded.exclusions ?? [])
          setLeftOut(local.leftOut ?? loaded.leftOut ?? [])
          setDiscount(local.discount)
          setTaxRate(local.taxRate ?? loaded.taxRate ?? 0)
          setCreditApplied(local.designCreditApplied ?? loaded.designCreditApplied ?? false)
          setDirty(true)
          setEdited(true)
          setRestoredAt(local.savedAt)
        } else {
          setDrafts(toDraftItems(loaded.items))
          setTerms(loaded.terms)
          setExclusions(loaded.exclusions ?? [])
          setLeftOut(loaded.leftOut ?? [])
          setDiscount(discountText(loaded.discount))
          setTaxRate(loaded.taxRate ?? 0)
          setCreditApplied(loaded.designCreditApplied ?? false)
          setDirty(designCreditStale(loaded))
        }
        if (loaded.status === 'draft') {
          casePageApi
            .listMeasurements(loaded.caseId)
            .then((listed) => setSpaces(Array.isArray(listed) ? listed : []))
            .catch(() => undefined)
        }
        setAreaChange(loaded.status === 'draft' ? loaded.areaCheck : null)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [quoteId, caseHint])

  useEffect(() => {
    if (!quote) {
      return
    }
    if (edited) {
      saveLocalQuote(quote, { drafts, terms, discount, taxRate, designCreditApplied: creditApplied, exclusions, leftOut })
    } else {
      clearLocalQuote(quote.id)
    }
  }, [quote, edited, drafts, terms, discount, taxRate, creditApplied, exclusions, leftOut])

  function apply(updated: Quote) {
    setQuote(updated)
    if (!askingPrices) {
      setItemsKept(updated.items.length > 0)
    }
    setDrafts(isWideScreen() ? withKeysOf(drafts, toDraftItems(updated.items)) : toDraftItems(updated.items))
    setTerms(updated.terms)
    setExclusions(updated.exclusions ?? [])
    setLeftOut(updated.leftOut ?? [])
    setDiscount(discountText(updated.discount))
    setTaxRate(updated.taxRate ?? 0)
    setCreditApplied(updated.designCreditApplied ?? false)
    setDirty(designCreditStale(updated))
    setEdited(false)
    setStashedAt(null)
    setRestoredAt(null)
    setError('')
  }

  function markEdited() {
    typed.current++
    setDirty(true)
    setEdited(true)
    setStashedAt(new Date())
    setNotice('')
  }

  function changeItems(next: DraftItem[]) {
    setDrafts(next)
    markEdited()
  }

  function blockWrong(): boolean {
    const wrong = wrongCells(drafts)
    if (wrong.length > 0) {
      setError(wrongCellsMessage(drafts, wrong))
      editor.current?.revealCells(wrong)
      return true
    }
    const discountAmount = discount.trim() ? parseMoney(discount) : 0
    if (discountAmount === null || discountAmount < 0) {
      setError(`優惠折讓${moneyExample}`)
      revealField(discountInput.current)
      return true
    }
    return false
  }

  async function save(): Promise<boolean> {
    if (!quote || blockWrong()) {
      return false
    }
    const { items } = toLineItems(drafts)
    setSaveState({ phase: 'saving' })
    const typedBefore = typed.current
    try {
      const shown = shownAmounts(quote, drafts, discount, taxRate, creditApplied ? agreedDesignCredit(quote) : 0)
      const updated = await quotesApi.updateQuote(quoteId, items, terms, parseMoney(discount) ?? 0, taxRate, creditApplied, filledExclusions(exclusions), leftOut)
      if (typed.current !== typedBefore) {
        setQuote(updated)
        setSaveState({ phase: 'saved', at: new Date() })
        setError('儲存的同時內容又改了，剛改的還沒存，請再按一次')
        return false
      }
      apply(updated)
      setNotice('')
      setSaveState({ phase: 'saved', at: new Date() })
      if ((updated.designCredit ?? 0) !== shown.designCredit) {
        setError('設計委託單的折抵約定剛改變，折抵和總計已照新約定更新，請再看一次金額')
        await refreshPayments(updated.caseId)
        return false
      }
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setSaveState({ phase: 'failed' })
      return false
    }
  }

  async function refreshPayments(caseId: number) {
    const latest = await casePageApi.listPayments(caseId).catch(() => null)
    if (latest) {
      paymentsInfo.set(latest)
    }
  }

  function showInstallments(latest: Payments) {
    paymentsInfo.set(latest)
    void refreshVersionDiff()
  }

  async function refreshVersionDiff() {
    if (quote?.versionDiff) {
      const latest = await quotesApi.getQuote(quoteId).catch(() => null)
      setQuote((shown) => shown && latest ? { ...shown, versionDiff: latest.versionDiff } : shown)
    }
  }

  async function saveChanges() {
    if (quote && (await save())) {
      await refreshPayments(quote.caseId)
    }
  }

  async function saveByKey() {
    if (saveState.phase === 'saving' || sending.busy) {
      return
    }
    const wrong = wrongCells(drafts).length
    if (wrong > 0) {
      setNotice(`還有 ${wrong} 格要改，先暫存在這台裝置`)
      return
    }
    if (!dirty || (await save())) {
      setNotice('已儲存')
      if (dirty && quote) {
        await refreshPayments(quote.caseId)
      }
    }
  }

  useSaveKey(quote?.status === 'draft', () => void saveByKey())

  function saveBeforeExcel(event: MouseEvent) {
    if (quote?.status !== 'draft' || !dirty || savedForExcel.current) {
      savedForExcel.current = false
      return
    }
    event.preventDefault()
    void save().then((saved) => {
      if (saved) {
        savedForExcel.current = true
        excelLink.current?.click()
      }
    })
  }

  async function send(caseId: number) {
    if (dirty && !(await save())) {
      return
    }
    try {
      apply(await quotesApi.sendQuote(quoteId))
      setNotice('已產生確認連結，傳給業主即可')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    await refreshPayments(caseId)
  }

  const sendNow = useLatestCallback(() => {
    if (quote) {
      void sending.run(() => send(quote.caseId))
    }
  })

  const guardMilestones = useLatestCallback(() => {
    if (knownMilestones(payments)?.length === 0) {
      setMilestonePrompt(true)
      return
    }
    sendNow()
  })

  const guardUnits = useLatestCallback(() => {
    void unitGuard.guard(drafts, guardMilestones)
  })

  function sendDespiteUnits() {
    unitGuard.close()
    guardMilestones()
  }

  function comparedNow(estimate = estimateToCompare(estimates)) {
    if (!quote || !estimate) {
      return null
    }
    const draft = quote.status === 'draft'
    return compareWithEstimate(estimate, {
      items: draft ? drafts.map((item) => ({ trade: item.trade, amount: draftAmount(item) })) : quote.items,
      discount: draft ? (parseMoney(discount) ?? 0) : quote.discount,
      taxRate: draft ? taxRate : (quote.taxRate ?? 0),
    })
  }

  const guardNeeds = useLatestCallback(() => {
    void needsGate.guard(guardExclusions)
  })

  const guardExclusions = useLatestCallback(() => {
    if (wordingConflicts({ exclusions, leftOut }, drafts).length > 0) {
      setExclusionPrompt(true)
      return
    }
    guardLeftOut()
  })

  function sendDespiteExclusions() {
    setExclusionPrompt(false)
    guardLeftOut()
  }

  function guardLeftOut() {
    if (pendingLines({ exclusions, leftOut }).length > 0) {
      setLeftOutPrompt(true)
      return
    }
    guardEstimate()
  }

  function sendWithLeftOut() {
    setLeftOutPrompt(false)
    setLeftOut(confirmLeftOut(leftOut))
    guardEstimate()
  }

  function goFixExclusions() {
    setExclusionPrompt(false)
    setLeftOutPrompt(false)
    revealField(exclusionBox.current)
  }

  function changeWording(nextExclusions: string[], nextTerms: string, nextLeftOut: LeftOutItem[]) {
    setExclusions(nextExclusions)
    setLeftOut(nextLeftOut)
    setTerms(nextTerms)
    markEdited()
  }

  function excludeForClient(texts: string[]) {
    const next = withExclusions(exclusions, texts)
    if (next.length > exclusions.length) {
      changeWording(next, terms, leftOut)
    }
    const added = next.slice(exclusions.length)
    setNotice(added.length > 0 ? `「不含這些」加了${added.join('、')}，業主會看到` : next.length >= maxExclusions ? `「不含這些」已經有 ${maxExclusions} 條，加不進去` : '「不含這些」裡本來就有了')
  }

  const guardEstimate = useLatestCallback(() => {
    if (payments?.splitBase?.basis !== 'contract' && (comparedNow()?.over ?? 0) > 0) {
      setEstimatePrompt(true)
      return
    }
    guardCredit()
  })

  const checks = [...studioGate.needs, estimatesInfo, paymentsInfo]
  const checkThenSend = useWhenLoaded(checks, () => (allLoaded(studioGate.needs) ? studioGate.guard(guardNeeds) : guardNeeds()))

  function requestSend() {
    setSendTaps((taps) => taps + 1)
    if (!blockWrong()) {
      checkThenSend.start()
    }
  }

  function uncheckedText(): string {
    return [studioGate.needs.some(({ phase }) => phase === 'failed') && '工作室資料', estimatesInfo.phase === 'failed' && '概算', paymentsInfo.phase === 'failed' && '付款分期'].filter(Boolean).join('、')
  }

  function sendDespiteEstimate() {
    setEstimatePrompt(false)
    guardCredit()
  }

  function goSeeEstimate() {
    setEstimatePrompt(false)
    estimateBox.current?.querySelector('details')?.setAttribute('open', '')
    revealField(estimateBox.current)
  }

  function guardCredit() {
    if (quote && agreedDesignCredit(quote) > 0 && !creditApplied) {
      setCreditPrompt(true)
      return
    }
    guardUnits()
  }

  function changeCredit(applied: boolean) {
    setCreditApplied(applied)
    setCreditPrompt(false)
    markEdited()
  }

  function sendWithoutCredit() {
    setCreditPrompt(false)
    guardUnits()
  }

  function applyUnit(key: string, match: CatalogItem) {
    setDrafts(drafts.map((item) => (item.key === key ? applyCatalogMatch(item, match, caseData?.areaPing ?? 0) : item)))
    markEdited()
  }

  function sendWithoutMilestones() {
    setMilestonePrompt(false)
    sendNow()
  }

  function goSetMilestones() {
    setMilestonePrompt(false)
    revealField(milestonePresets.current)
  }

  function unfinishedText(): string {
    const unpriced = unpricedItems(drafts)
    const withoutQuantity = itemsWithoutQuantity(drafts)
    if (unpriced.length + withoutQuantity.length > 0) {
      return `還有${[unpriced.length > 0 ? ` ${unpriced.length} 項沒填單價` : '', withoutQuantity.length > 0 ? ` ${withoutQuantity.length} 項沒填數量` : ''].filter(Boolean).join('、')}`
    }
    return toLineItems(drafts).error || (discount.trim() && (parseMoney(discount) ?? -1) < 0 ? '優惠折讓要是整數元' : '')
  }

  async function applyPreset(caseId: number, preset: SplitPreset) {
    if (settingMilestones) {
      return
    }
    setSettingMilestones(true)
    try {
      const unfinished = unfinishedText()
      if (dirty && !unfinished && !(await save())) {
        setError((reason) => `${reason.replace(/。$/, '')}。付款分期還沒套用，請再點一次「${preset.label}」。`)
        return
      }
      const current = await casePageApi.listPayments(caseId)
      const unfilled = new Set([...unpricedItems(drafts), ...itemsWithoutQuantity(drafts)].map(({ key }) => key))
      const tradeSteps = stepsForQuoteTrades(preset.steps, drafts.map((draft) => ({ trade: draft.trade, amount: unfilled.has(draft.key) ? Math.max(draftAmount(draft), 1) : draftAmount(draft) })))
      paymentsInfo.set(await paymentsApi.replacePayments(caseId, splitByPercents(current.splitBase?.total ?? 0, tradeSteps.steps)))
      await refreshVersionDiff()
      setMilestonePrompt(false)
      setError('')
      const renamed = tradeSteps.renamed.length > 0 ? `報價裡沒有範本寫的工種，所以${renamedStepsText(tradeSteps.renamed)}。` : ''
      const waiting = dirty && unfinished ? `${unfinished}，報價還沒儲存` : ''
      setNotice(`已排好付款分期（${preset.label}）${waiting && `。${waiting}`}`)
      setMilestoneNote(renamed)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setSettingMilestones(false)
    }
  }

  async function saveAreaPing(areaPing: number) {
    if (caseData) {
      caseInfo.set({ ...caseData, ...(await casesApi.updateCase(caseData.id, { ...caseData, areaPing })) })
    }
  }

  async function dismissAreaCheck() {
    const previous = areaChange
    setAreaChange(null)
    try {
      await quotesApi.dismissQuoteAreaCheck(quoteId)
    } catch (failure) {
      setAreaChange(previous)
      setError(errorMessage(failure))
    }
  }

  async function withdraw() {
    try {
      apply(await quotesApi.withdrawQuote(quoteId))
      setNotice('')
      setTakenBack(true)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function revise() {
    try {
      const next = await quotesApi.reviseQuote(quoteId)
      void navigate(keepAgenda(quotePath(next.id, next.caseId), params), { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function dropRevision() {
    const restored = await quotesApi.dropQuoteRevision(quoteId)
    clearLocalQuote(quoteId)
    void navigate(keepAgenda(quotePath(restored.id, restored.caseId), params), { replace: true })
  }

  function explainedNow(): string {
    if (!quote || !payments || payments.splitBase?.basis === 'contract') {
      return ''
    }
    const seen = estimateSeenBefore(estimates, quote.status === 'draft' ? null : quote.sentAt)
    const compared = seen && comparedNow(seen)
    return compared ? estimateExplanation(compared, (quote.status === 'draft' ? creditApplied : (quote.designCredit ?? 0) > 0)) : ''
  }

  const explanation = explainedNow()
  const note = useQuoteNote(quoteId, explanation)

  if (!quote) {
    return (
      <main className="page page--wide">
        <PageHeader title="報價" backTo="/" />
        <ErrorText message={error} />
      </main>
    )
  }

  const trialPath = (trade = '') => keepAgenda(quoteTrialPath(quote.id, quote.caseId, trade), params)
  const backTo = spaceBackPath(params, quote.caseId) ?? caseTabBack(params, quote.caseId, 'quotes')
  const message = quoteMessage(caseData ?? { name: '', clientName: '' }, quote, note.text)
  const awaitingClient = quote.status === 'sent' && quote.shareToken !== ''
  const messageNeeds = [caseInfo, estimatesInfo, paymentsInfo]
  const milestones = knownMilestones(payments)
  const isRevision = payments?.splitBase?.basis === 'contract'
  const showMilestones = milestones !== null && (quote.status === 'draft' || quote.status === 'sent')
  const handling = checkThenSend.waiting || studioGate.checking || needsGate.checking || unitGuard.checking || sending.busy
  const agreedCredit = creditApplied ? agreedDesignCredit(quote) : 0
  const amounts = shownAmounts(quote, drafts, discount, taxRate, agreedCredit)
  const over = overLimitUnlessBudget(caseData, amounts.total)
  const comparison = comparedNow()
  const conflicts = exclusionPrompt ? wordingConflicts({ exclusions, leftOut }, drafts) : []
  const unconfirmed = leftOutPrompt ? pendingLines({ exclusions, leftOut }) : []
  const areaCheckCount = quote.status === 'draft' ? drafts.filter((item) => needsAreaCheck(areaCheck, item)).length : 0

  const pricesFirst = quote.status === 'draft' && itemsKept
  const crewPrices = (
    <CrewPricePanel caseId={quote.caseId} drafts={drafts} editable={quote.status === 'draft'} compact={pricesFirst} asking={askingPrices} onAskingChange={setAskingPrices} onChange={changeItems} onMarkUp={() => setMarkingUp(true)} onExclude={excludeForClient} />
  )

  return (
    <main className="page page--with-bar page--wide">
      <PageHeader title={`第 ${quote.version} 版報價`} backTo={backTo} />
      <div className={quote.status === 'draft' ? 'held-while-sending' : 'held-while-sending quote-sent'} inert={sending.busy}>
        <div className="quote-sent__head">
          {(quote.status === 'sent' || quote.status === 'confirmed') && <SentDesignCreditNote quote={quote} busy={revising.busy} onRevise={() => void revising.run(revise)} />}
          {awaitingClient && explanation && (
            <div ref={noteBox} tabIndex={-1}>
              <QuoteEstimateNote note={note} suggested={explanation} />
            </div>
          )}
          {awaitingClient ? (
            <SentShareCard token={quote.shareToken} message={message} needs={messageNeeds} opened={openedLabel(findOpen('quote', quote.id))} sentFromBar />
          ) : (
            <p className="row">
              <StatusBadge status={quote.status} label={quote.newer?.status === 'draft' ? '改版中' : undefined} />
              <span className="muted">
                {quote.status === 'superseded'
                  ? quote.sentAt && `${formatDateTime(quote.sentAt)} 傳給業主`
                  : quote.confirmedBy
                    ? `${quote.confirmedBy} 於 ${formatDateTime(quote.confirmedAt)} 確認`
                    : quote.status === 'draft'
                      ? `${caseData?.name ?? ''}${drafts.length > 0 ? '，點項目即可修改' : ''}`
                      : '等業主在 LINE 點連結確認'}
              </span>
            </p>
          )}
          {quote.newer && <ReplacedQuoteNotice caseId={quote.caseId} newer={quote.newer} />}
          {quote.status === 'draft' && quote.replacesVersion && !quote.sentAt && <UnsentVersionNotice version={quote.version} replaces={quote.replacesVersion} onDrop={dropRevision} />}
          {quote.signed && <SignatureImage src={signatureUrl('quote', quote.id)} name={quote.confirmedBy} />}
          <NoticeStack>
            {quote.status === 'sent' && (
              <QuoteValidity
                quote={quote}
                caseData={caseData ?? { name: '', clientName: '' }}
                needs={[caseInfo]}
                onReminded={(updated) => {
                  setQuote(updated)
                  setError('')
                }}
                onUpdated={(updated) => {
                  setQuote(updated)
                  setError('')
                  setNotice(updated.validUntil ? `報價有效期限已改為 ${formatValidUntil(updated.validUntil)}` : '')
                }}
                onError={setError}
              />
            )}
            <WaitingQuestions count={waitingQuestions} />
          </NoticeStack>
          {quote.status === 'sent' && over > 0 && <p className="text-warning">{overLimitText(over)}</p>}
          {quote.status === 'sent' && (
            <div className="button-row button-row--split">
              {!quote.designCreditOutdated && <ReviseSentQuote version={quote.version} busy={revising.busy} onRevise={() => void revising.run(revise)} />}
              <QuoteTrialLink quoteId={quote.id} to={trialPath()} />
            </div>
          )}
          <ErrorText message={error || caseInfo.error} reveal />
          {restoredAt && <RestoredDraftNotice text={`已還原 ${formatShortDateTime(restoredAt)} 還沒儲存的修改。`} action="放棄修改" onDiscard={() => apply(quote)} />}
        </div>
        <div className="quote-sent__main">
          {areaCheck && areaCheckCount > 0 && (
            <div className="notice notice--action notice--warning" role="status">
              <span>{areaCheckNotice(areaCheck, areaCheckCount)}</span>
              <button type="button" className="button button--secondary button--small" onClick={() => void dismissAreaCheck()}>
                數量沒問題
              </button>
            </div>
          )}
          {quote.status === 'draft' && (
            <>
              <QuotePriceAdjust open={adjusting} drafts={drafts} onChange={changeItems} onClose={() => setAdjusting(false)} />
              <QuoteCostMarkup open={markingUp} drafts={drafts} onChange={changeItems} onClose={() => setMarkingUp(false)} />
            </>
          )}
          {quote.status === 'draft' && lists.map(({ list, listed }) => <ListQuoteNotice key={list.field} list={list} listed={listed} items={drafts} onChange={changeItems} />)}
          {pricesFirst && crewPrices}
          {quote.status === 'draft' && takenBack && <TakenBackNotice resendLabel="送給業主確認" />}
          {quote.status === 'draft' ? (
            <LineItemsEditor
              editorRef={editor}
              items={drafts}
              restored={restoredAt !== null}
              areaPing={caseData?.areaPing ?? 0}
              needsCheck={areaCheck ? (item) => needsAreaCheck(areaCheck, item) : undefined}
              spaces={spaces}
              needSpaces={needSpaces}
              addsFromMeasurements
              offersStart
              onAreaPing={caseData ? saveAreaPing : undefined}
              caseId={quote.caseId}
              lists={lists}
              menu={[
                ...(markupLines(drafts).length > 0 ? [{ label: '用成本定單價', onSelect: () => setMarkingUp(true) }] : []),
                ...(draftTrades(drafts).length > 0 ? [{ label: '依工種調價', onSelect: () => setAdjusting(true) }] : []),
              ]}
              deskNote={deskNote}
              bar={{ add: barAdd, note: deskNote }}
              onDiscount={() => revealField(discountInput.current)}
              onChange={changeItems}
            />
          ) : (
            <ItemsTable items={quote.items} total={quote.total} discount={quote.discount} designCredit={quote.designCredit} tax={quote.tax} />
          )}
          {quote.status === 'draft' && (
            <>
              <QuoteSpaceGaps items={drafts} rooms={[...spaces.map(({ name }) => name), ...needSpaces]} onChange={changeItems} />
              {lists.map(({ list, listed }) => (
                <ListQuoteImport key={list.field} list={list} listed={listed} items={drafts} onChange={changeItems} />
              ))}
              <MissingItems missing={missingItems} items={drafts} onChange={changeItems} onFillQuantity={(key) => editor.current?.revealItem(key, 'quantity')} />
            </>
          )}
          <DocumentQuestions caseId={quote.caseId} clientName={caseData?.clientName} kind="quote" documentId={quote.id} replacedIds={quote.replacedIds} onWaiting={setWaitingQuestions} />
          {quote.versionDiff && !dirty && <QuoteVersionDiff diff={quote.versionDiff} />}
        </div>
        <div className="quote-desk">
          <div className="quote-desk__column">
            <QuoteBudget
              budget={caseData?.budget}
              budgetText={caseData?.budgetQuote?.budgetText}
              total={amounts.total}
              quoteLabel={quote.status === 'draft' ? undefined : (quote.taxRate ?? 0) > 0 ? '目前報價（含稅）' : '目前報價'}
              note={separateDesignFeeNote(caseData?.summary?.designPaidTotal)}
              items={quote.status === 'draft' ? drafts.map((draft) => ({ trade: draft.trade, amount: draftAmount(draft) })) : quote.items}
              trialPath={quote.status === 'draft' || quote.status === 'sent' ? trialPath : undefined}
            />
            {quote.status === 'draft' && amounts.total > 0 && <QuoteTrialLink quoteId={quote.id} to={trialPath()} />}
            {comparison && (
              <div ref={estimateBox} tabIndex={-1}>
                <QuoteEstimate comparison={comparison} discount={amounts.discount} designCredit={amounts.designCredit} shownTotal={quote.status === 'draft' ? amounts.total : undefined} />
              </div>
            )}
            {!pricesFirst && crewPrices}
            <QuoteMargin
              drafts={quote.status === 'draft' ? drafts : toDraftItems(quote.items)}
              discount={amounts.discount + amounts.designCredit}
              editable={quote.status === 'draft'}
            />
            {quote.status === 'draft' && (
              <label className="field">
                <span>優惠折讓（選填）</span>
                <input
                  ref={discountInput}
                  className="input"
                  inputMode="numeric"
                  placeholder="例：抹零 3456"
                  value={discount}
                  onChange={(event) => {
                    setDiscount(event.target.value)
                    markEdited()
                  }}
                />
                <span className="hint">合約金額以折讓後的總計為準。</span>
              </label>
            )}
            {quote.status === 'draft' && <MoneyReading text={discount} />}
            {quote.status === 'draft' && (
              <QuoteDesignCredit
                quote={quote}
                applied={creditApplied}
                credit={amounts.designCredit}
                warning={doubleCreditWarning(drafts, discount, amounts.designCredit)}
                onChange={changeCredit}
              />
            )}
            {quote.status === 'draft' && (
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={taxRate > 0}
                  onChange={(event) => {
                    setTaxRate(event.target.checked ? BUSINESS_TAX_PERCENT : 0)
                    markEdited()
                  }}
                />
                <span>
                  加 {BUSINESS_TAX_PERCENT}% 營業稅（開發票）
                  {taxRate > 0 && (
                    <span className="hint">
                      {' '}
                      營業稅 <Money amount={amounts.tax} />
                      ，請款分期和之後的變更單也含稅。
                    </span>
                  )}
                </span>
              </label>
            )}
          </div>
          <div className="quote-desk__column">
            {quote.status === 'draft' ? (
              <div ref={exclusionBox} tabIndex={-1}>
                <QuoteExclusions
                  exclusions={exclusions}
                  leftOut={leftOut}
                  terms={terms}
                  items={drafts}
                  sources={{ past: missingItems.usual?.exclusions, estimated: estimateToCompare(estimates)?.lines.filter((line) => !line.included).map((line) => line.name) }}
                  onChange={changeWording}
                  onSeeItem={(key) => editor.current?.revealItem(key, 'name')}
                />
              </div>
            ) : (
              <QuoteLeftOut exclusions={quote.exclusions} items={quote.items} />
            )}
            {quote.status === 'draft' ? (
              <div className="stack">
                <label className="field">
                  <span>備註與條款（業主會看到）</span>
                  <textarea
                    className="input"
                    rows={5}
                    value={terms}
                    onChange={(event) => {
                      setTerms(event.target.value)
                      markEdited()
                    }}
                  />
                </label>
                <p className="hint">
                  新案子的報價會照抄這次的內容。<Link to="/studio/quote">看報價預設</Link>
                </p>
              </div>
            ) : (
              quote.terms && <QuoteTerms terms={quote.terms} />
            )}
            {showMilestones && (
              <QuoteMilestones
                caseId={quote.caseId}
                milestones={milestones}
                note={milestoneNote}
                isRevision={isRevision}
                quoteGap={quoteGapText(payments?.reconciliation, { version: quote.version, total: amounts.total })}
                pendingChange={quote.status === 'draft' && !isRevision && amounts.total !== quote.total ? { from: quote.total, to: amounts.total } : undefined}
                presetsRef={milestonePresets}
                busy={settingMilestones}
                onPreset={(preset) => void applyPreset(quote.caseId, preset)}
              >
                {!isRevision && payments && <CashGapAsk caseId={quote.caseId} basis={payments} terms={quote.terms} unsaved={dirty} onChanged={showInstallments} />}
              </QuoteMilestones>
            )}
            <a ref={excelLink} className="button button--secondary button--block" href={quoteXlsxUrl(quote.id)} download onClick={saveBeforeExcel}>
              下載 Excel
            </a>
            {quote.status === 'draft' && dirty && <p className="hint">會先儲存剛改的，再下載。</p>}
          </div>
        </div>
      </div>
      {quote.status === 'draft' && checkThenSend.failed && (
        <LoadRetryNotice key={sendTaps} text={`${uncheckedText()}沒載入，還沒檢查有沒有漏，所以還沒送出。`} onRetry={checkThenSend.start} skipLabel="不檢查，照樣傳" onSkip={checkThenSend.skip} />
      )}
      {quote.status === 'draft' && <StudioGateNotice gate={studioGate} />}
      {quote.status === 'draft' && <NeedsGateNotice gate={needsGate} caseId={quote.caseId} document="報價" from="quotes" onSend={guardExclusions} />}
      {quote.status === 'draft' && exclusionPrompt && conflicts.length > 0 && (
        <ExclusionGateNotice key={sendTaps} conflicts={conflicts} onBack={goFixExclusions} onSkip={sendDespiteExclusions} />
      )}
      {quote.status === 'draft' && unconfirmed.length > 0 && <LeftOutGateNotice key={sendTaps} lines={unconfirmed} onBack={goFixExclusions} onSend={sendWithLeftOut} />}
      {quote.status === 'draft' && estimatePrompt && comparison && comparison.over > 0 && (
        <EstimateGateNotice key={sendTaps} comparison={comparison} explained={explanation !== ''} onBack={goSeeEstimate} onSkip={sendDespiteEstimate} />
      )}
      {quote.status === 'draft' && creditPrompt && (
        <DesignCreditGateNotice key={sendTaps} agreed={agreedDesignCredit(quote)} onApply={() => changeCredit(true)} onSkip={sendWithoutCredit} />
      )}
      {quote.status === 'draft' && unitGuard.failed && (
        <LoadRetryNotice key={sendTaps} text="項目庫沒載入，不確定單位和單價有沒有漏改，所以還沒送出。" onRetry={guardUnits} skipLabel="不檢查，照樣傳" onSkip={sendDespiteUnits} />
      )}
      {quote.status === 'draft' && unitGuard.catalog && (
        <DefaultUnitNotice key={sendTaps} drafts={drafts} catalog={unitGuard.catalog} onApply={applyUnit} onSend={sendDespiteUnits} />
      )}
      {quote.status === 'draft' && milestonePrompt && milestones?.length === 0 && (
        <MilestoneGateNotice key={sendTaps} onSet={goSetMilestones} onSkip={sendWithoutMilestones} />
      )}
      {quote.status === 'sent' && <WithdrawSent document="報價" resendLabel="送給業主確認" onWithdraw={() => void withdraw()} />}
      <ActionBar
        status={quote.status === 'draft' ? undefined : notice}
        notice={
          quote.status === 'draft' ? (
            <QuoteBarStatus
              wrong={wrongCells(drafts)}
              missing={missingItems}
              overLimit={overLimitText(over)}
              onTrim={() => void navigate(trialPath())}
              notice={notice}
              save={{ state: saveState, dirty, stashedAt }}
              onJump={(cells) => editor.current?.revealCells(cells)}
              breakdown={breakdownText(drafts, amounts)}
              noteRef={setDeskNote}
              addRef={setBarAdd}
            />
          ) : (
            awaitingClient &&
            explanation &&
            note.text.trim() && (
              <div className="estimate-note__bar">
                <span>LINE 訊息會附上和概算不同的說明</span>
                <button type="button" className="button button--quiet button--small" onClick={() => revealField(noteBox.current)}>
                  看說明
                </button>
              </div>
            )
          )
        }
      >
        <span className="action-bar__total">
          {(quote.status === 'draft' ? taxRate : (quote.taxRate ?? 0)) > 0 ? '總計（含稅）' : '總計'}
          <Money amount={dirty ? amounts.total : quote.total} />
        </span>
        {quote.status === 'draft' && (
          <>
            <button type="button" className="button button--secondary" onClick={() => void saveChanges()} disabled={!dirty || saveState.phase === 'saving' || sending.busy}>
              儲存
            </button>
            <button type="button" className="button button--primary" disabled={handling} aria-busy={handling} onClick={requestSend}>
              {handling ? '處理中…' : '送給業主確認'}
            </button>
          </>
        )}
        {awaitingClient && !quote.designCreditOutdated && (
          <LineShareLink className="button button--line" message={messageWithLink(message, quote.shareToken)} needs={messageNeeds}>
            傳到 LINE
          </LineShareLink>
        )}
      </ActionBar>
    </main>
  )
}

export default QuotePage
