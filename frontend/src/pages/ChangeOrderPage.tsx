import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { SignatureThumb } from '../components/signedQuote/lazySignedQuote.ts'
import type { CatalogItem, ChangeOrder, ChangeOrderInput, Measurement, Selection, SelectionTakeBack } from '../api/types.ts'
import ChangeOrderRecoveryNotice from '../components/ChangeOrderRecoveryNotice.tsx'
import ActionBar from '../components/ActionBar.tsx'
import AmountInClientWords from '../components/AmountInClientWords.tsx'
import ChangeOrderReminder from '../components/ChangeOrderReminder.tsx'
import ChangeOrderShift from '../components/ChangeOrderShift.tsx'
import CrewResultNotice from '../components/CrewResultNotice.tsx'
import DefaultUnitNotice from '../components/DefaultUnitNotice.tsx'
import ErrorText from '../components/ErrorText.tsx'
import ItemsTable from '../components/ItemsTable.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import LineItemsEditor, { type LineItemsEditorHandle } from '../components/LineItemsEditor.tsx'
import Money from '../components/Money.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import RestoredDraftNotice from '../components/RestoredDraftNotice.tsx'
import ProposalDelete from '../components/ProposalDelete.tsx'
import QuoteMargin from '../components/QuoteMargin.tsx'
import ChangePhotos from '../components/changes/ChangePhotos.tsx'
import ChangeReason from '../components/changes/ChangeReason.tsx'
import ChangeRevisions from '../components/changes/ChangeRevisions.tsx'
import UntradedNotice from '../components/changes/UntradedNotice.tsx'
import ItemFacts from '../components/ItemFacts.tsx'
import SeenBy from '../components/SeenBy.tsx'
import SentShareCard from '../components/SentShareCard.tsx'
import StudioGateNotice from '../components/StudioGateNotice.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import UnpricedNotice from '../components/UnpricedNotice.tsx'
import TakenBackNotice from '../components/TakenBackNotice.tsx'
import WithdrawSent from '../components/WithdrawSent.tsx'
import { caseTabBack } from '../lib/agendaPath.ts'
import { afterSignGap, afterSignText } from '../lib/budgetGap.ts'
import { revealField } from '../lib/reveal.ts'
import { recoverChangeOrder } from '../lib/changeOrderRecovery.ts'
import { changeOrderBillingText } from '../lib/changeOrderBilling.ts'
import { amountIn, withoutAmounts } from '../lib/clientWords.ts'
import { changeOrderMessage } from '../lib/clientMessages.ts'
import { changeOrderNeedsReminder } from '../lib/clientReminders.ts'
import { convertedRequestMessage, originRequest } from '../lib/clientRequests.ts'
import { readChangeOrderDraft } from '../lib/drafts.ts'
import { formatDateTime, formatShortDateTime, parseWholeNumber, todayInTaipei, unbrokenMoney } from '../lib/format.ts'
import { selectionPath, selectionsFromChangeOrder } from '../lib/selections.ts'
import { blankItem, crewCostItem, draftAmount, isUntouchedBlank, lumpSumUnit, toDraftItems, toLineItems, type DraftItem } from '../lib/items.ts'
import { untradedItems } from '../lib/changeTrades.ts'
import { leftOutLines, readLeftOut } from '../lib/changeRevisions.ts'
import { wrongCells, wrongCellsMessage } from '../lib/itemIssues.ts'
import { clearLocalChangeOrder, clearLocalChangeOrderEdit, loadLocalChangeOrder, loadLocalChangeOrderEdit, saveLocalChangeOrder, saveLocalChangeOrderEdit } from '../lib/localDrafts.ts'
import { clearPendingPhotos } from '../lib/pendingPhotos.ts'
import { useNeedSpaces } from '../lib/useNeedSpaces.ts'
import { useLatestCallback } from '../lib/useLatestCallback.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useSaveKey } from '../lib/useSaveKey.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import { useSingleRun } from '../lib/useSingleRun.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import { useChangeOrderBillingPreview } from '../lib/useChangeOrderBillingPreview.ts'
import { applyCatalogMatch } from '../lib/defaultUnit.ts'
import { useDefaultUnitGuard } from '../lib/useDefaultUnitGuard.ts'
import { BUSINESS_TAX_PERCENT, businessTax } from '../lib/tax.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import '../styles/quote-desk.css'
import '../styles/change-start.css'
import { casePageApi } from '../api/casePage.ts'
import { quotesApi } from '../api/quotes.ts'
import { changeOrderXlsxUrl } from '../api/exportUrls.ts'
import { signatureUrl, photoUrl, thumbUrl } from '../api/fileUrls.ts'
import { ApiError, errorMessage } from '../api/request.ts'
import { formatDay } from '../lib/dateText.ts'
import { selectionTitle } from '../lib/selectionDecisions.ts'
import { useLinkOpens } from '../lib/useLinkOpens.ts'
import SendDocumentLink from '../components/SendDocumentLink.tsx'

type Content = { title: string; reason: string; drafts: DraftItem[]; photoIds: number[]; extraDays: string; replyDays: number }

const emptyContent = (): Content => ({ title: '', reason: '', drafts: [blankItem()], photoIds: [], extraDays: '', replyDays: 0 })

function contentOf({ title, reason, items, photoIds, extraDays, replyDays, crewAsked }: ChangeOrder): Content {
  return { title, reason, drafts: crewAsked ? [crewCostItem(crewAsked, title)] : toDraftItems(items), photoIds, extraDays: extraDays > 0 ? String(extraDays) : '', replyDays }
}

const replyDayOptions = [0, 1, 3, 7, 14]

function deleteConsequence(order: ChangeOrder, selections: Selection[], fromRequest: boolean, stopsCrew: boolean): string {
  if (order.revises) {
    return `業主退回的 #${order.revises.number} 會留著，要改可以再按一次「修改再傳」。`
  }
  const returned = [
    selections.length > 0 ? `「${selections.map(selectionTitle).join('、')}」的價差會放回選材頁` : '',
    fromRequest ? '業主提的需求會變回還沒處理' : '',
    stopsCrew ? '師傅回報的問題會變回待處理' : '',
  ].filter(Boolean)
  return returned.length > 0 ? `${returned.join('，')}。` : ''
}

function ChangeOrderPage() {
  const { orderId } = useParams()
  const [opened, setOpened] = useState({ orderId, savedAs: '', round: 0 })
  if (opened.orderId !== orderId) {
    setOpened(opened.savedAs === orderId ? { ...opened, orderId } : { orderId, savedAs: '', round: opened.round + 1 })
  }
  return <ChangeOrderEditor key={opened.round} onSavedAs={(id) => setOpened((current) => ({ ...current, savedAs: String(id) }))} />
}

function ChangeOrderEditor({ onSavedAs }: { onSavedAs: (id: number) => void }) {
  const params = useParams()
  const navigate = useNavigate()
  const [query] = useSearchParams()
  const studioGate = useStudioGate('contact')
  const location = useLocation()
  const [lineDraft] = useState(() => (params.orderId ? null : readChangeOrderDraft(location.state)))
  const [photosPending, setPhotosPending] = useState(0)
  const [uploaderRound, setUploaderRound] = useState(0)
  const [orderId, setOrderId] = useState<number | null>(params.orderId ? Number(params.orderId) : null)
  const [order, setOrder] = useState<ChangeOrder | null>(null)
  const [caseId, setCaseId] = useState<number>(params.caseId ? Number(params.caseId) : 0)
  const caseInfo = useLoaded(caseId ? `case:${caseId}` : null, () => casePageApi.getCase(caseId))
  const caseData = caseInfo.value
  const requestsInfo = useLoaded(caseId ? `requests:${caseId}` : null, () => casePageApi.listClientRequests(caseId))
  const selectionsInfo = useLoaded(caseId ? `selections:${caseId}` : null, async () => {
    const listed = await casePageApi.listSelections(caseId)
    return Array.isArray(listed) ? listed : []
  })
  const selections = selectionsInfo.value ?? []
  const [takeBacks, setTakeBacks] = useState<SelectionTakeBack[]>([])
  const [spaces, setSpaces] = useState<Measurement[]>([])
  const [startsNew] = useState(() => !params.orderId && lineDraft === null)
  const [restored, setRestored] = useState(() => (startsNew && caseId ? loadLocalChangeOrder(caseId) : null))
  const addsLater = startsNew && query.get('add') === 'later'
  const [title, setTitle] = useState(lineDraft?.title ?? (restored?.title || (addsLater ? '加做之前延後的項目' : '')))
  const [reason, setReason] = useState(lineDraft?.reason ?? restored?.reason ?? '')
  const [drafts, setDrafts] = useState<DraftItem[]>(() => restored?.drafts ?? [blankItem()])
  const [photoIds, setPhotoIds] = useState<number[]>(restored?.photoIds ?? [])
  const [extraDays, setExtraDays] = useState(restored?.extraDays ?? '')
  const [replyDays, setReplyDays] = useState(restored?.replyDays ?? 0)
  const typed = JSON.stringify({ title, reason, drafts, photoIds, extraDays, replyDays })
  const [opened, setOpened] = useState(typed)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [removing, setRemoving] = useState(false)
  const [takenBackToEdit, setTakenBackToEdit] = useState(false)
  const [amountAllowed, setAmountAllowed] = useState('')
  const [leftOut] = useState(() => readLeftOut(location.state))
  const [refused, setRefused] = useState<{ deleted: boolean; selections: Selection[] } | null>(null)
  const findOpen = useLinkOpens(orderId === null ? 0 : caseId)
  const createdHere = useRef<number | null>(null)
  const saving = useSingleRun()
  const [sending, setSending] = useState(false)
  const [askingTrades, setAskingTrades] = useState(false)
  const editor = useRef<LineItemsEditorHandle>(null)
  const titleInput = useRef<HTMLInputElement>(null)
  const amountNotice = useRef<HTMLDivElement>(null)
  const wide = useWideScreen()
  const [deskNote, setDeskNote] = useState<HTMLElement | null>(null)
  const unitGuard = useDefaultUnitGuard()
  const editable = !order || order.status === 'draft'
  const needSpaces = useNeedSpaces(caseId, editable)
  const backTo = caseTabBack(query, caseId, 'changes')
  const pickedSelections = order ? selectionsFromChangeOrder(selections, order.id) : []
  const taxRate = caseData?.summary?.taxRate ?? order?.taxRate ?? 0
  const recovery = refused && order ? recoverChangeOrder({ drafts, reason }, order, refused.selections) : null
  const amountTold = editable ? amountIn(title) || amountIn(reason) : ''
  const amountToCheck = amountTold === amountAllowed ? '' : amountTold
  const noLines = editable && drafts.every(isUntouchedBlank)
  const emptyDraft = noLines && order !== null && order.items.length === 0
  const draftSubtotal = drafts.reduce((sum, d) => sum + draftAmount(d), 0)
  const draftTotal = draftSubtotal + businessTax(draftSubtotal, taxRate)
  const afterSign = editable && caseData ? afterSignGap(caseData.budget, caseData.summary?.contractTotal ?? 0, draftTotal) : null
  const draftBillingText = useChangeOrderBillingPreview(caseId, orderId, draftTotal, title, editable && !removing && (orderId === null || order !== null))

  function fill({ title, reason, drafts, photoIds, extraDays, replyDays }: Content): Content {
    setTitle(title)
    setReason(reason)
    setDrafts(drafts)
    setPhotoIds(photoIds)
    setExtraDays(extraDays)
    setReplyDays(replyDays)
    return { title, reason, drafts, photoIds, extraDays, replyDays }
  }

  useEffect(() => {
    if (orderId === null || orderId === createdHere.current) {
      return
    }
    quotesApi
      .getChangeOrder(orderId)
      .then((loaded) => {
        const local = loadLocalChangeOrderEdit(loaded)
        setOrder(loaded)
        setCaseId(loaded.caseId)
        setRestored(local)
        setOpened(JSON.stringify(fill(contentOf(loaded))))
        if (local) {
          fill({ ...contentOf(loaded), ...local })
        }
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [orderId])

  useEffect(() => {
    if (!startsNew || !caseId) {
      return
    }
    if (orderId === null) {
      saveLocalChangeOrder(caseId, { title, reason, drafts, photoIds, extraDays, replyDays })
    } else {
      clearLocalChangeOrder(caseId)
      void clearPendingPhotos(`changeOrder:${caseId}`)
    }
  }, [startsNew, caseId, orderId, title, reason, drafts, photoIds, extraDays, replyDays])

  useEffect(() => {
    if (!order) {
      return
    }
    if (order.status === 'draft' && typed !== opened) {
      saveLocalChangeOrderEdit(order, JSON.parse(typed) as Content)
    } else {
      clearLocalChangeOrderEdit(order.id)
    }
  }, [order, typed, opened])

  const photosKey = orderId !== null ? `changeOrderEdit:${orderId}` : startsNew ? `changeOrder:${caseId}` : undefined

  function discardRestored() {
    setRestored(null)
    const kept = fill(order ? contentOf(order) : emptyContent())
    if (order) {
      setOpened(JSON.stringify(kept))
    }
    if (photosKey) {
      void clearPendingPhotos(photosKey).then(() => setUploaderRound((round) => round + 1))
    }
  }

  useEffect(() => {
    if (caseId) {
      casePageApi
        .listSelectionTakeBacks(caseId)
        .then((listed) => setTakeBacks(Array.isArray(listed) ? listed : []))
        .catch(() => undefined)
      casePageApi
        .listMeasurements(caseId)
        .then((listed) => setSpaces(Array.isArray(listed) ? listed : []))
        .catch(() => undefined)
    }
  }, [caseId])

  function blockWrong(items = drafts): boolean {
    const wrong = wrongCells(items)
    if (wrong.length === 0) {
      return false
    }
    setError(wrongCellsMessage(items, wrong))
    editor.current?.revealCells(wrong)
    return true
  }

  function buildInput(typed = { drafts, reason }): ChangeOrderInput | null {
    if (blockWrong(typed.drafts)) {
      return null
    }
    const days = extraDays.trim() === '' ? 0 : parseWholeNumber(extraDays)
    if (days === null || days < 0 || days > 365) {
      setError('工期增加天數請填 0 到 365 的整數')
      return null
    }
    if (!title.trim()) {
      setError('請寫一句為什麼要改')
      revealField(titleInput.current)
      return null
    }
    return { title: title.trim(), reason: typed.reason.trim(), items: toLineItems(typed.drafts).items, photoIds, extraDays: days, replyDays }
  }

  async function store(input: ChangeOrderInput, target: number | null): Promise<ChangeOrder> {
    const saved = target === null ? await quotesApi.createChangeOrder(caseId, input) : await quotesApi.updateChangeOrder(target, input)
    setOrder(saved)
    setRestored(null)
    setError('')
    setRefused(null)
    const billed = new Set(input.items.map((item) => item.selectionId))
    const released = order?.items.some((item) => item.selectionId && !billed.has(item.selectionId)) ?? false
    setNotice(released ? '已儲存，拿掉的價差已放回選材頁' : '已儲存')
    if (released || input.items.some((item) => item.selectionId)) {
      selectionsInfo.reload()
    }
    if (order?.parked) {
      caseInfo.reload()
    }
    if (target === null) {
      if (order) {
        clearLocalChangeOrderEdit(order.id)
      }
      createdHere.current = saved.id
      onSavedAs(saved.id)
      setOrderId(saved.id)
      leaveQuietly(() => navigate(`/change-orders/${saved.id}`, { replace: true }))
    }
    return saved
  }

  const typedNow = useLatestCallback(() => typed)

  async function save(): Promise<ChangeOrder | null> {
    const input = buildInput()
    if (!input) {
      return null
    }
    const saved = typedNow()
    try {
      const stored = await store(input, orderId)
      setOpened(saved)
      if (typedNow() !== saved) {
        setNotice('已儲存，儲存時又改的內容還沒存，請再按一次')
      }
      return stored
    } catch (failure) {
      if (!(await offerToKeepTyped(failure))) {
        setError(errorMessage(failure))
      }
      return null
    }
  }

  function saveByKey() {
    const wrong = wrongCells(drafts).length
    if (wrong > 0) {
      setNotice(`還有 ${wrong} 格要改，還沒儲存`)
    } else if (order && typed === opened) {
      setNotice('已儲存')
    } else if (photosPending === 0 && !saving.busy) {
      void saving.run(save)
    }
  }

  useSaveKey(editable, saveByKey)

  async function saveBeforeLeaving(): Promise<boolean> {
    if (photosPending > 0) {
      setError('照片還沒傳完，傳好再儲存')
      return false
    }
    return (await save()) !== null
  }

  const keptOnThisPhone = startsNew || order !== null
  const { form: editing } = useKeepTyping<HTMLDivElement>({ value: editable && !keptOnThisPhone ? typed : opened, saved: opened, what: title.trim() || '變更單', save: saveBeforeLeaving })

  async function offerToKeepTyped(failure: unknown): Promise<boolean> {
    if (!order || !(failure instanceof ApiError) || (failure.status !== 404 && failure.status !== 409)) {
      return false
    }
    const deleted = failure.status === 404
    const latest = await casePageApi.listSelections(caseId).catch(() => null)
    if (!latest || (!deleted && recoverChangeOrder({ drafts, reason }, order, latest).takenBack.length === 0)) {
      return false
    }
    setError('')
    setNotice('')
    setRefused({ deleted, selections: latest })
    return true
  }

  async function saveTyped() {
    if (!refused || !recovery) {
      return
    }
    const input = buildInput(recovery)
    if (!input) {
      return
    }
    setDrafts(recovery.drafts)
    setReason(recovery.reason)
    try {
      await store(input, refused.deleted ? null : orderId)
      setOpened(JSON.stringify({ title, ...recovery, photoIds, extraDays, replyDays }))
      setNotice(refused.deleted ? '已存成新的草稿' : '已儲存')
      selectionsInfo.reload()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function send() {
    setSending(true)
    try {
      const saved = await save()
      if (!saved) {
        return
      }
      setOrder(await quotesApi.sendChangeOrder(saved.id))
      setNotice('已產生簽認連結，傳給業主同意後再請師傅施作')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setSending(false)
    }
  }

  const sendNow = useLatestCallback(() => void saving.run(send))

  const guardUnits = useLatestCallback(() => void unitGuard.guard(drafts, sendNow))

  function sendDespiteUnits() {
    unitGuard.close()
    sendNow()
  }

  function sendToClient() {
    if (amountToCheck) {
      revealField(amountNotice.current)
      return
    }
    if (!buildInput()) {
      return
    }
    if (untradedItems(drafts).length > 0) {
      unitGuard.close()
      setAskingTrades(true)
      return
    }
    goOnSending()
  }

  function goOnSending() {
    setAskingTrades(false)
    studioGate.guard(guardUnits)
  }

  function pickTrade(key: string, trade: string) {
    setDrafts(drafts.map((item) => (item.key === key ? { ...item, trade } : item)))
  }

  function dropAmount() {
    setTitle(withoutAmounts(title))
    setReason(withoutAmounts(reason))
  }

  function applyUnit(key: string, match: CatalogItem) {
    setDrafts(drafts.map((item) => (item.key === key ? applyCatalogMatch(item, match, { areaPing: 0, spaces: [] }) : item)))
  }

  function settleCrewResult() {
    caseInfo.reload()
    setNotice('已記下，首頁不再提醒')
  }

  function settleShift(text: string) {
    setOrder((current) => current && { ...current, shift: undefined })
    caseInfo.reload()
    setNotice(text)
  }

  async function park() {
    if (!order) {
      return
    }
    try {
      setOrder(await quotesApi.parkChangeOrder(order.id))
      caseInfo.reload()
      setError('')
      setNotice('首頁不再提醒這張，再按儲存或送出就會恢復')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function revise(declined: ChangeOrder) {
    try {
      const revision = await quotesApi.reviseChangeOrder(declined.id)
      await navigate(`/change-orders/${revision.id}${location.search}`, { state: { leftOut: leftOutLines(declined, revision) } })
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function remove() {
    if (!order) {
      return
    }
    setRemoving(true)
    try {
      await quotesApi.deleteChangeOrder(order.id)
      clearLocalChangeOrderEdit(order.id)
      leaveQuietly(() => navigate(backTo, { replace: true }))
    } catch (failure) {
      setRemoving(false)
      throw failure
    }
  }

  async function withdraw() {
    if (!order) {
      return
    }
    try {
      setOrder(await quotesApi.withdrawChangeOrder(order.id))
      caseInfo.reload()
      setNotice('')
      setTakenBackToEdit(true)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (orderId === null && caseInfo.missing) {
    return <MissingCasePage title="新增變更單" />
  }

  if (orderId !== null && !order) {
    return (
      <main className="page">
        <PageHeader title="變更單" backTo={caseId ? backTo : '/'} />
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const billingText = order ? changeOrderBillingText(order.total, order.status, order.billing) : ''
  const total = editable ? draftTotal : (order?.total ?? 0)
  const origin = order ? originRequest(requestsInfo.value ?? [], order.id) : undefined
  const takenBack = order?.status === 'draft' ? takeBacks.filter((entry) => entry.changeOrderId === order.id) : []
  const message = !order
    ? ''
    : origin
      ? convertedRequestMessage(caseData?.clientName ?? '', origin, order)
      : changeOrderMessage(caseData ?? { name: '', clientName: '' }, order)
  const stopsCrew = order !== null && Boolean(caseData?.summary?.crewChangeDrafts?.includes(order.id))
  const remindedAtHome = order?.status === 'draft' && (stopsCrew || Boolean(caseData?.summary?.changeDrafts?.includes(order.id)))
  const crewResultUntold = order !== null && Boolean(caseData?.summary?.crewResultsToTell?.includes(order.id))
  const deleteDraft = (action: string) =>
    order?.status === 'draft' && (
      <ProposalDelete label={`變更單 #${order.number}`} action={action} consequence={deleteConsequence(order, pickedSelections, origin !== undefined, stopsCrew)} needs={[caseInfo, requestsInfo, selectionsInfo]} onDelete={remove} />
    )
  const awaitingClient = order?.status === 'sent' && order.shareToken !== ''
  const messageNeeds = [caseInfo, requestsInfo]
  const handling = studioGate.checking || unitGuard.checking || sending

  return (
    <main className={editable ? 'page page--with-bar page--wide' : 'page page--with-bar'}>
      <PageHeader title={order ? `變更單 #${order.number}` : '新增變更單'} backTo={backTo} />
      <div className="held-while-sending" inert={sending}>
      {order && awaitingClient && (
        <SentShareCard token={order.shareToken} message={message} needs={messageNeeds} link={findOpen('change_order', order.id)} sentFromBar />
      )}
      {order && !awaitingClient && (
        <div className="row">
          <StatusBadge status={order.status} />
          {order.decidedBy && (
            <span className="muted">
              {' '}
              {order.decidedBy} 於 {formatDateTime(order.decidedAt)} {order.status === 'approved' ? '同意' : '退回'}
            </span>
          )}
          {order.signed && (
            <Suspense fallback={<span className="signature-space" />}>
              <SignatureThumb src={signatureUrl('change_order', order.id)} name={order.decidedBy} />
            </Suspense>
          )}
        </div>
      )}
      {order && crewResultUntold && <CrewResultNotice caseId={caseId} orderId={order.id} quiet={order.status === 'rejected'} onSettled={settleCrewResult} />}
      {order && <ChangeRevisions order={order} />}
      {leftOut.length > 0 && <p className="notice notice--warning">「{leftOut.join('、')}」業主正在重選或已開在別張，沒有放進這張。</p>}
      {order?.shift && <ChangeOrderShift order={order} shift={order.shift} quiet={crewResultUntold} onSettled={settleShift} />}
      {remindedAtHome && (
        <div className="notice notice--warning notice--action">
          <span>{stopsCrew ? '師傅停工等這張變更單，還沒傳給業主。' : '這張草稿還沒傳給業主。'}</span>
          <button type="button" className="button button--quiet button--small" onClick={() => void park()}>
            這張先不傳了
          </button>
        </div>
      )}
      {order && takenBack.length > 0 && (
        <p className="notice notice--warning">
          業主收回了「{[...new Set(takenBack.map(selectionTitle))].join('、')}」的確認，草稿已拿掉這一行。
        </p>
      )}
      {emptyDraft && deleteDraft('刪除這張空草稿')}
      {pickedSelections.length > 0 && (
        <p>
          {pickedSelections.some(({ inPersonAt }) => inPersonAt) ? '來自當面選定的選材：' : '來自業主確認的選材：'}<Link to={selectionPath(caseId, pickedSelections[0].id)}>{pickedSelections.map(selectionTitle).join('、')}</Link>
        </p>
      )}
      {order?.rejectReason && <p className="notice notice--warning">退回原因：{order.rejectReason}</p>}
      <ErrorText message={error} reveal />
      {refused && recovery && <ChangeOrderRecoveryNotice deleted={refused.deleted} recovery={recovery} onSave={saveTyped} />}
      {restored && editable && <RestoredDraftNotice text={`已還原 ${formatShortDateTime(restored.savedAt)} 還沒儲存的${order ? '修改' : '變更單'}。`} action={order ? '放棄修改' : '清空重寫'} onDiscard={discardRestored} />}
      {editable ? (
        <div ref={editing} className="stack">
          <div className="quote-desk change-start">
            <div className="quote-desk__column">
              {caseId > 0 && <ChangePhotos key={uploaderRound} caseId={caseId} photoIds={photoIds} onChange={setPhotoIds} onPendingChange={setPhotosPending} persistKey={photosKey} />}
            </div>
            <div className="quote-desk__column">
              <ChangeReason inputRef={titleInput} title={title} reason={reason} onTitle={setTitle} onReason={setReason} />
              {amountToCheck && <AmountInClientWords noticeRef={amountNotice} words={amountToCheck} onDrop={dropAmount} onKeep={() => setAmountAllowed(amountToCheck)} />}
            </div>
          </div>
          {takenBackToEdit && <TakenBackNotice resendLabel="送給業主簽認" />}
          <LineItemsEditor editorRef={editor} restored={restored !== null} items={drafts} onChange={setDrafts} caseId={caseId} startWithLater={addsLater} allowDeduction spaces={spaces} needSpaces={needSpaces} deskNote={deskNote} Facts={ItemFacts} />
          {order?.crewAsked && (
            <p className="hint no-print">
              成本填了師傅報的 {unbrokenMoney(order.crewAsked.amount)}
              {order.crewAsked.unit !== lumpSumUnit && `／${order.crewAsked.unit}`} <SeenBy who="me" />
            </p>
          )}
          {draftBillingText && <p className="notice">{draftBillingText}</p>}
          {afterSign && (
            <p className={`budget-after ${afterSign.state === 'within' ? 'muted' : afterSign.state === 'over' ? 'text-danger' : 'text-warning'}`} data-state={afterSign.state}>
              {afterSignText(afterSign)}
            </p>
          )}
          <div className="change-days">
            <label className="field">
              <span>工期增加（天）</span>
              <input className="input" inputMode="numeric" placeholder="0" value={extraDays} onChange={(e) => setExtraDays(e.target.value)} />
            </label>
            <label className="field">
              <span>請業主回覆期限</span>
              <select className="input" value={replyDays} onChange={(e) => setReplyDays(Number(e.target.value))}>
                {replyDayOptions.map((days) => (
                  <option key={days} value={days}>
                    {days === 0 ? '不設期限' : `送出後 ${days} 天內`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {extraDays.trim() !== '' && <p className="hint">業主同意後，預計完工日會自動往後延。</p>}
        </div>
      ) : (
        order && (
          <div className="stack">
            <h2>{order.title}</h2>
            {order.reason && <p className="pre-wrap">{order.reason}</p>}
            {order.extraDays > 0 && <p>工期增加 {order.extraDays} 天</p>}
            {order.status === 'sent' && order.replyBy && !changeOrderNeedsReminder(order, todayInTaipei()) && <p className="muted">請業主於 {formatDay(order.replyBy)}前回覆</p>}
            <ChangeOrderReminder
              order={order}
              caseData={caseData ?? { name: '', clientName: '' }}
              needs={[caseInfo]}
              onReminded={(updated) => {
                setOrder(updated)
                setError('')
              }}
              onError={setError}
            />
            <ItemsTable items={order.items} total={order.total} tax={order.tax} change />
            {billingText && <p className="notice">{billingText}</p>}
            <a className="button button--secondary button--block" href={changeOrderXlsxUrl(order.id)} download>
              下載 Excel
            </a>
            <div className="photo-grid">
              {order.photoIds.map((id) => (
                <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
                  <img src={thumbUrl(photoUrl(id))} alt="變更單照片" loading="lazy" />
                </a>
              ))}
            </div>
          </div>
        )
      )}
      {(editable || order) && (
        <QuoteMargin name="變更單毛利" drafts={editable ? drafts : toDraftItems(order?.items ?? [])} discount={0} editable={editable} />
      )}
      {editable && taxRate > 0 && (
        <p className="hint">
          這個案件的報價有加 {BUSINESS_TAX_PERCENT}% 營業稅，變更單也照項目淨額加稅：營業稅 <Money amount={businessTax(draftSubtotal, taxRate)} />
        </p>
      )}
      </div>
      {editable && askingTrades && <UntradedNotice caseId={caseId} title={title} drafts={drafts} onPick={pickTrade} onSend={goOnSending} />}
      {editable && <StudioGateNotice gate={studioGate} />}
      {editable && unitGuard.failed && (
        <LoadRetryNotice text="項目庫沒載入，不確定單位和單價有沒有漏改，所以還沒送出。" onRetry={guardUnits} skipLabel="不檢查，照樣傳" onSkip={sendDespiteUnits} />
      )}
      {editable && unitGuard.catalog && <DefaultUnitNotice drafts={drafts} catalog={unitGuard.catalog} onApply={applyUnit} onSend={sendDespiteUnits} />}
      {!emptyDraft && deleteDraft('刪除這張草稿')}
      {order?.status === 'sent' && <WithdrawSent document="變更單" resendLabel="送給業主簽認" onWithdraw={() => void withdraw()} />}
      <ActionBar status={notice} notice={
          noLines ? (
            <p id="no-lines" className="action-bar__status action-bar__status--due">
              還沒有項目，加了才能送給業主
            </p>
          ) : (
            editable && <UnpricedNotice wrong={wrongCells(drafts)} onJump={(cells) => editor.current?.goFill(cells)} />
          )
        }>
        <span className="action-bar__total">
          {(editable ? taxRate : (order?.taxRate ?? 0)) > 0 ? '淨額（含稅）' : '淨額'}
          <Money amount={total} />
        </span>
        {wide && <div ref={setDeskNote} className="desk-note" />}
        {editable && (
          <>
            <button type="button" className="button button--secondary" disabled={photosPending > 0 || saving.busy} onClick={() => void saving.run(save)}>
              儲存
            </button>
            <button type="button" className="button button--primary" disabled={noLines || photosPending > 0 || handling || saving.busy} aria-busy={handling} aria-describedby={noLines ? 'no-lines' : undefined}
              onClick={sendToClient}
            >
              {handling ? '處理中…' : '送給業主簽認'}
            </button>
          </>
        )}
        {order?.status === 'rejected' && !order.revisedBy && (
          <button type="button" className="button button--primary" disabled={saving.busy} aria-busy={saving.busy} onClick={() => void saving.run(() => revise(order))}>
            {saving.busy ? '處理中…' : '修改再傳'}
          </button>
        )}
        {order && awaitingClient && (
          <SendDocumentLink token={order.shareToken} message={message} needs={messageNeeds} link={findOpen('change_order', order.id)} onShared={() => setNotice('')} />
        )}
      </ActionBar>
    </main>
  )
}

export default ChangeOrderPage
