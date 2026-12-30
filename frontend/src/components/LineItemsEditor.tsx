import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type ComponentType, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { laterItemsApi } from '../api/laterItems.ts'
import type { CatalogItem, LaterItems, Measurement, QuoteBundle, QuoteBundleItems, QuoteSource, SurfaceSchedule } from '../api/types.ts'
import { newSession, stillThere, withCatalogItem, withNewItems, type AddSession } from '../lib/addSession.ts'
import { formatAmount, formatMoney, parseMoney } from '../lib/format.ts'
import { canMove, groupItems, matchesSearch, moveInSection, openAllUpTo, settleHeld, type HeldItem, type ItemGroup } from '../lib/itemGroups.ts'
import { blankItem, draftAmount, duplicateItem, fromCatalog, insertInSiteOrder, isUnpriced, isUntouchedBlank, lacksQuantity, listDetailOf, sectionOf, sectionsOf, toDraftItems, usualPriceOf, type DraftItem, type ItemField } from '../lib/items.ts'
import { hasLinesFrom, missingFrom, type ListedForQuote, type QuoteList } from '../lib/listQuote.ts'
import type { PasteUndo } from '../lib/pasteItems.ts'
import { laterGroups } from '../lib/laterItems.ts'
import { discountHint, firstMissingField, type WrongCell } from '../lib/itemIssues.ts'
import { tradeKey } from '../lib/tradeKey.ts'
import { quickUnits } from '../lib/units.ts'
import { quantitySource, startingQuantity } from '../lib/startingQuantity.ts'
import { useItemsGrid } from '../lib/useItemsGrid.ts'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import AddItemsSheet, { type ItemSource } from './AddItemsSheet.tsx'
import BundlePicker from './BundlePicker.tsx'
import DeskNote from './DeskNote.tsx'
import DeskGrid from './DeskGrid.tsx'
import type { CellRequest } from './desk/ItemsGrid.tsx'
import ItemActionsMenu, { type ItemAction } from './ItemActionsMenu.tsx'
import type { ItemFactsProps } from './ItemFacts.tsx'
import ItemForm, { type FieldAlert } from './ItemForm.tsx'
import LaterItemsSheet from './LaterItemsSheet.tsx'
import ListItemsSheet from './ListItemsSheet.tsx'
import MeasuredItemsSheet from './MeasuredItemsSheet.tsx'
import Money from './Money.tsx'
import PastQuoteSheet from './PastQuoteSheet.tsx'
import QuoteStart from './QuoteStart.tsx'
import SaveBundleSheet from './SaveBundleSheet.tsx'
import TradeIconLater from './TradeIconLater.tsx'
import TradeOrderSheet from './TradeOrderSheet.tsx'
import UndoNotice from './UndoNotice.tsx'
import '../styles/items-editor.css'
import { casePageApi } from '../api/casePage.ts'
import { catalogApi } from '../api/catalog.ts'
import { loadPage } from '../lib/lazyPage.ts'
import { quotesApi } from '../api/quotes.ts'
import { listDetailText } from '../lib/tradeGroups.ts'

export type LineItemsEditorHandle = {
  revealItem: (key: string, field: ItemField) => void
  revealCells: (cells: Pick<WrongCell, 'key' | 'field'>[]) => void
  goFill: (cells: Pick<WrongCell, 'key' | 'field'>[]) => void
}

export type ListSource = { list: QuoteList; listed: ListedForQuote | null }

type Props = {
  items: DraftItem[]
  onChange: (items: DraftItem[]) => void
  caseId?: number
  allowDeduction?: boolean
  areaPing?: number
  needsCheck?: (item: DraftItem) => boolean
  spaces?: Measurement[]
  needSpaces?: string[]
  addsFromMeasurements?: boolean
  startWithLater?: boolean
  lists?: ListSource[]
  menu?: ItemAction[]
  editorRef?: Ref<LineItemsEditorHandle>
  restored?: boolean
  deskNote?: HTMLElement | null
  bar?: { add: HTMLElement | null; note: HTMLElement | null }
  onDiscount?: () => void
  offersStart?: boolean
  onAreaPing?: (areaPing: number) => Promise<void>
  Facts?: ComponentType<ItemFactsProps>
}

type Sheet = 'none' | 'add' | 'bundle' | 'saveBundle' | 'measured' | 'past' | 'later' | 'order' | QuoteList

const noSpaces: Measurement[] = []
const noNames: string[] = []
const noLists: ListSource[] = []
const noActions: ItemAction[] = []
const offeredCatalogTrades = 12

function tradeChoices(items: DraftItem[], catalog: CatalogItem[]): string[] {
  const used = [...new Set(items.map((item) => item.trade.trim()).filter(Boolean))]
  const known = new Set(used.map(tradeKey))
  const others: string[] = []
  for (const trade of catalog.map((item) => item.trade.trim())) {
    if (trade && !known.has(tradeKey(trade)) && others.length < offeredCatalogTrades) {
      known.add(tradeKey(trade))
      others.push(trade)
    }
  }
  return [...used, ...others]
}

function itemDetail(item: DraftItem, source: string): string {
  const price = parseMoney(item.unitPrice)
  const priceText = price === null ? (item.unitPrice.trim() ? '單價看不懂' : '未填單價') : formatMoney(price)
  const space = item.space?.trim() ? `${item.space.trim()}・` : ''
  return `${space}${item.quantity.trim() ? `${item.quantity} ${item.unit}${source && `（${source}）`}` : `未填數量（${item.unit}）`} × ${priceText}${usualPriceOf(item) ? `（平常 ${formatAmount(usualPriceOf(item))}）` : ''}${item.brandModel ? `，${item.brandModel}` : ''}`
}

function groupGaps({ unpriced, withoutQuantity }: ItemGroup, toCheck: number): string[] {
  return [unpriced > 0 ? `${unpriced} 項未定價` : '', withoutQuantity > 0 ? `${withoutQuantity} 項未填數量` : '', toCheck > 0 ? `${toCheck} 項請檢查數量` : ''].filter(Boolean)
}

function LineItemsEditor({
  items,
  onChange,
  caseId = 0,
  allowDeduction = false,
  areaPing = 0,
  needsCheck,
  spaces = noSpaces,
  needSpaces = noNames,
  addsFromMeasurements = false,
  startWithLater = false,
  lists = noLists,
  menu = noActions,
  editorRef,
  restored = false,
  deskNote,
  bar,
  onDiscount,
  offersStart = false,
  onAreaPing,
  Facts,
}: Props) {
  const [firstOpen] = useState(() => (restored ? undefined : items.find((item) => !item.name.trim())))
  const [openKey, setOpenKey] = useState<string | null>(firstOpen?.key ?? null)
  const [held, setHeld] = useState<HeldItem | null>(firstOpen ? { key: firstOpen.key, section: sectionOf(firstOpen) } : null)
  const [shownSection, setShownSection] = useState<string | null>(firstOpen ? sectionOf(firstOpen) : null)
  const [foldedSections, setFoldedSections] = useState<string[]>([])
  const [showAll, setShowAll] = useState(false)
  const [workingKey, setWorkingKey] = useState<string | null>(null)
  const [landed, setLanded] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [sheet, setSheet] = useState<Sheet>(startWithLater ? 'later' : 'none')
  const [session, setSession] = useState<AddSession>(newSession)
  const [startQuery, setStartQuery] = useState('')
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [bundles, setBundles] = useState<QuoteBundle[] | 'failed' | null>(null)
  const [pastQuotes, setPastQuotes] = useState<QuoteSource[] | 'failed' | null>(null)
  const [later, setLater] = useState<LaterItems | 'failed' | null>(null)
  const [chosen, setChosen] = useState<((items: DraftItem[], surfaces?: SurfaceSchedule) => DraftItem[]) | 'failed' | null>(null)
  const [inherited, setInherited] = useState<{ key: string; trade: string } | null>(null)
  const [nameFocus, setNameFocus] = useState<{ key: string; seq: number } | null>(null)
  const [fieldAlert, setFieldAlert] = useState<FieldAlert | null>(null)
  const [undoSection, setUndoSection] = useState('')
  const catalogRequested = useRef(false)
  const sourcesRequested = useRef(false)
  const reveal = useRef<'open' | 'summary' | 'landed' | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const grid = useItemsGrid()
  const desk = grid !== null
  const [cellRequest, setCellRequest] = useState<CellRequest | null>(null)
  const [leftOut, setLeftOut] = useState<string[]>([])
  const [pasted, setPasted] = useState<PasteUndo | null>(null)
  const [pastStart, setPastStart] = useState<QuoteSource | null>(null)
  const [broughtIn, setBroughtIn] = useState<{ before: DraftItem[]; after: DraftItem[]; text: string } | null>(null)
  const [stuck, setStuck] = useState<{ key: string; items: DraftItem[]; text: string } | null>(null)

  const scope = { areaPing, spaces: onAreaPing ? spaces : noSpaces }
  const sourceOf = (item: DraftItem) => quantitySource(item, scope)
  const surfaces = lists.find(({ list }) => list.field === 'surface')?.listed?.rows?.surfaces
  const starting = offersStart && items.length === 0
  const sheetBehind: Sheet = starting ? 'none' : 'add'
  const undoable = broughtIn?.after === items ? broughtIn : null
  const openItem = items.find(({ key }) => key === openKey)
  const heldNow = openItem && !desk ? held : null
  const groups = groupItems(items, heldNow)
  const ordered = groups.flatMap((group) => group.items)
  const position = new Map(ordered.map((item, index) => [item.key, index + 1]))
  const long = items.length > openAllUpTo
  const folds = long && !showAll
  const searching = long && query.trim() !== ''
  const visible = (item: DraftItem) => !searching || (desk ? !leftOut.includes(item.key) : item.key === openKey || matchesSearch(item, query))
  const shownGroups = groups.map((group) => ({ group, rows: group.items.filter(visible) })).filter(({ rows }) => rows.length > 0)
  const shownItems = shownGroups.flatMap(({ rows }) => rows)
  const headed = groups.length > 1 || sectionsOf(items).some((section) => section !== sectionOf({ trade: '' }))
  const total = items.reduce((sum, item) => sum + draftAmount(item), 0)
  const working = items.find(({ key }) => key === workingKey) ?? items.findLast((item) => sectionOf(item) === shownSection) ?? items.at(-1)
  const canSaveBundle = items.some((item) => !item.deduction && item.name.trim())

  const removal = useUndoableRemoval(items, onChange)

  useEffect(() => {
    if ((openKey === null && sheet !== 'add' && !desk) || catalogRequested.current) {
      return
    }
    catalogRequested.current = true
    catalogApi
      .listCatalog('')
      .then((listed) => Array.isArray(listed) && setCatalog(listed))
      .catch(() => undefined)
  }, [openKey, sheet, desk])

  function readChosen(ofCase: number) {
    Promise.all([casePageApi.listSelections(ofCase), loadPage(() => import('../lib/selectionItems.ts'))])
      .then(([selections, { chosenLines }]) => setChosen(() => (current: DraftItem[], onSurfaces?: SurfaceSchedule) => chosenLines(Array.isArray(selections) ? selections : [], current, onSurfaces)))
      .catch(() => setChosen('failed'))
  }
  const loadChosen = useEffectEvent(readChosen)

  useEffect(() => {
    if ((sheet !== 'add' && !starting) || sourcesRequested.current) {
      return
    }
    sourcesRequested.current = true
    catalogApi
      .listQuoteBundles()
      .then((listed) => setBundles(Array.isArray(listed) ? listed : []))
      .catch(() => setBundles('failed'))
    if (caseId) {
      quotesApi
        .listQuoteSources(caseId)
        .then((listed) => setPastQuotes(Array.isArray(listed) ? listed : []))
        .catch(() => setPastQuotes('failed'))
      laterItemsApi
        .list(caseId)
        .then(setLater)
        .catch(() => setLater('failed'))
      if (offersStart) {
        loadChosen(caseId)
      }
    }
  }, [sheet, starting, caseId, offersStart])

  useEffect(() => {
    const wanted = reveal.current
    if (!wanted) {
      return
    }
    reveal.current = null
    if (wanted === 'landed') {
      root.current?.querySelector('.item-row--landed, .items-grid__row--landed')?.scrollIntoView?.({ block: 'center' })
      return
    }
    const row = root.current?.querySelector('.item-row--open')
    row?.scrollIntoView?.({ block: 'nearest' })
    row?.querySelector('.item-row__done')?.scrollIntoView?.({ block: 'nearest' })
    const head = row?.closest('.trade-group')?.querySelector('.trade-group__head')
    if (row && row.getBoundingClientRect().top < (head?.getBoundingClientRect().bottom ?? 0)) {
      row.scrollIntoView?.({ block: 'start' })
    }
    if (wanted === 'summary') {
      row?.querySelector<HTMLElement>('.item-row__summary')?.focus({ preventScroll: true })
    }
  }, [openKey, landed, nameFocus])

  useImperativeHandle(editorRef, () => ({ revealItem: (key, field) => goFill([{ key, field }]), revealCells, goFill }))

  function goFill(cells: Pick<WrongCell, 'key' | 'field'>[]) {
    revealCells(cells, true)
  }

  function revealCells(cells: Pick<WrongCell, 'key' | 'field'>[], unanswered = false) {
    const [first] = cells
    if (!first) {
      return
    }
    const { key, field } = first
    if (desk) {
      search('')
      goToCell(key, field, Object.fromEntries(cells.toReversed().map((cell) => [cell.key, cell.field])), unanswered)
      return
    }
    if (openKey !== key) {
      show(key, settled())
    }
    alertField(key, field, unanswered)
  }

  function alertField(key: string, field: ItemField, unanswered: boolean) {
    setFieldAlert((current) => ({ key, field, unanswered, seq: (current?.seq ?? 0) + 1 }))
  }

  function goToCell(key: string, field: ItemField, alerts: Record<string, ItemField> = {}, unanswered = false) {
    setCellRequest((current) => ({ key, field, alerts, unanswered, seq: (current?.seq ?? 0) + 1 }))
  }

  function search(text: string) {
    setQuery(text)
    setLeftOut(text.trim() ? items.filter((item) => !matchesSearch(item, text)).map(({ key }) => key) : [])
  }

  function settled(): DraftItem[] {
    return settleHeld(items, heldNow)
  }

  function commit(next: DraftItem[]) {
    if (next !== items) {
      onChange(next)
    }
  }

  function show(key: string, next: DraftItem[], how: 'open' | 'summary' = 'open', cell: ItemField = 'name') {
    const item = next.find((candidate) => candidate.key === key)
    if (!item) {
      return
    }
    commit(next)
    if (desk) {
      setWorkingKey(key)
      setLanded([])
      setNotice('')
      goToCell(key, cell)
      return
    }
    reveal.current = how
    setInherited(null)
    setOpenKey(key)
    setHeld({ key, section: sectionOf(item) })
    setWorkingKey(key)
    showSection(sectionOf(item))
    setLanded([])
    setNotice('')
    setFieldAlert((current) => current && { ...current, key: '' })
  }

  function showToFill(item: DraftItem, next: DraftItem[]) {
    const missing = firstMissingField(item)
    show(item.key, next, missing ? 'open' : 'summary', missing)
    if (missing && !desk) {
      alertField(item.key, missing, true)
    }
  }

  function focusNameOf(key: string) {
    setNameFocus((current) => ({ key, seq: (current?.seq ?? 0) + 1 }))
  }

  function showSection(section: string) {
    setShownSection(section)
    setFoldedSections((folded) => folded.filter((name) => name !== section))
  }

  function close() {
    const next = settled()
    const row = root.current?.querySelector('.item-row--open')
    commit(next)
    setOpenKey(null)
    setInherited(null)
    if (next !== items && openItem) {
      land([openItem.key], next, `已移到${sectionOf(openItem)}`)
      return
    }
    requestAnimationFrame(() => row?.scrollIntoView?.({ block: 'nearest' }))
  }

  function land(keys: string[], next: DraftItem[], message: string) {
    const last = next.findLast(({ key }) => keys.includes(key))
    if (!last) {
      return
    }
    reveal.current = 'landed'
    setWorkingKey(last.key)
    showSection(sectionOf(last))
    setLanded(keys)
    setNotice(message)
  }

  function sectionOpen(section: string): boolean {
    return searching || heldNow?.section === section || (folds ? shownSection === section : !foldedSections.includes(section))
  }

  function toggleSection(section: string, head: HTMLElement) {
    const opening = !sectionOpen(section)
    if (openItem && (folds || heldNow?.section === section)) {
      commit(settled())
      setOpenKey(null)
    }
    setShownSection(opening ? section : null)
    setFoldedSections(opening ? foldedSections.filter((name) => name !== section) : [...foldedSections, section])
    requestAnimationFrame(() => head.closest('section')?.scrollIntoView?.({ block: 'nearest' }))
  }

  function update(key: string, patch: Partial<DraftItem>) {
    onChange(items.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  }

  function remove(item: DraftItem) {
    const section = heldNow?.section ?? sectionOf(item)
    setUndoSection(items.some((other) => other !== item && sectionOf(other) === section) ? section : '')
    removal.remove(item, item.name.trim() || (isUntouchedBlank(item) ? '' : '沒有名稱的項目'))
    setOpenKey(null)
    setInherited(null)
  }

  function duplicate(item: DraftItem) {
    const base = settled()
    const copy = duplicateItem(item)
    show(copy.key, base.toSpliced(base.indexOf(item) + 1, 0, copy))
  }

  function placed(item: DraftItem): DraftItem {
    return { ...item, space: working?.space }
  }

  function addBlank(name: string) {
    setSheet('none')
    setSession(newSession)
    setQuery('')
    const untouched = items.find(isUntouchedBlank)
    if (untouched) {
      focusNameOf(untouched.key)
      show(untouched.key, name ? items.map((item) => (item === untouched ? { ...item, name } : item)) : items)
      return
    }
    const base = settled()
    const trade = working?.trade.trim() ?? ''
    const item = { ...placed(blankItem(trade)), name }
    show(item.key, insertInSiteOrder(base, [item]))
    focusNameOf(item.key)
    setInherited(trade ? { key: item.key, trade } : null)
  }

  function openAdd(search = '') {
    commit(settled())
    setOpenKey(null)
    setInherited(null)
    setStartQuery(search)
    setSession(newSession)
    setNotice('')
    setSheet('add')
  }

  function finishAdding() {
    setSheet('none')
    setQuery('')
    const added = items.filter(({ key }) => session.keys.includes(key))
    const unfinished = groupItems(added).flatMap((group) => group.items).find((item) => isUnpriced(item) || lacksQuantity(item))
    if (unfinished) {
      showToFill(unfinished, items)
      setLanded(session.keys)
    } else {
      land(session.keys, items, `已加入 ${added.length} 項`)
    }
  }

  function addFromCatalog(picked: CatalogItem) {
    const item = placed(fromCatalog(picked, startingQuantity(picked, { ...scope, space: working?.space })))
    onChange(insertInSiteOrder(items, [item]))
    setWorkingKey(item.key)
    setSession(withCatalogItem(session, picked.id, item.key))
  }

  function undoAdd(item: DraftItem) {
    const next = items.filter((other) => other !== item)
    onChange(next)
    setSession(stillThere(session, next))
  }

  function addedFrom(next: DraftItem[], message: string) {
    onChange(next)
    setSession(withNewItems(session, items, next, message))
    setSheet('add')
  }

  function addPast(added: DraftItem[], caseName: string, converted: number) {
    const next = insertInSiteOrder(items, added)
    const text = `已從「${caseName}」加入 ${added.length} 項${converted > 0 ? `，${converted} 項換算過數量` : ''}。`
    setBroughtIn({ before: items, after: next, text })
    if (items.every(isUntouchedBlank)) {
      onChange(next)
      setSheet('none')
      land(added.map(({ key }) => key), next, text)
      return
    }
    addedFrom(next, text)
  }

  function undoBroughtIn({ before }: { before: DraftItem[] }) {
    onChange(before)
    setBroughtIn(null)
    setNotice('')
    setLanded([])
  }

  function openPast(source: QuoteSource | null) {
    setPastStart(source)
    setSheet('past')
  }

  function addBundle(bundle: QuoteBundle, expanded: QuoteBundleItems) {
    const refreshed = expanded.refreshed > 0 ? `，其中 ${expanded.refreshed} 項單價已更新為項目庫最新價` : ''
    addedFrom(insertInSiteOrder(items, toDraftItems(expanded.items)), `已加入「${bundle.name}」${expanded.items.length} 項${refreshed}。`)
  }

  function fillFromCatalog(item: DraftItem, picked: CatalogItem) {
    const { trade, name, unit, quantity, unitPrice, brandModel, unitCost } = fromCatalog(picked, startingQuantity(picked, { ...scope, space: item.space }))
    const keepQuantity = item.quantity.trim() !== '' && item.quantity.trim() !== '1'
    update(item.key, { trade: trade.trim() ? trade : item.trade, name, unit, unitPrice, brandModel, unitCost, quantity: keepQuantity ? item.quantity : quantity })
  }

  const listSources = lists.flatMap(({ list, listed }): ItemSource[] => {
    if (!listed || listed.counts.length === 0) {
      return []
    }
    const left = hasLinesFrom(list, items) ? missingFrom(list, items, listed.counts).length : 0
    return [{ label: list.name, note: left > 0 ? `${left} 種還沒加` : undefined, onOpen: () => setSheet(list) }]
  })
  const laterCount = later === 'failed' ? 0 : laterGroups(later).reduce((sum, { items: waiting }) => sum + waiting.length, 0)
  const chosenItems = chosen === 'failed' || !chosen ? [] : chosen(items, surfaces)
  const otherSources: ItemSource[] = [
    ...(chosen === 'failed' && caseId ? [{ label: '業主選定的材料', note: '沒載入，再試', onOpen: () => readChosen(caseId) }] : []),
    ...(chosenItems.length > 0 ? [{ label: '業主選定的材料', note: `${chosenItems.length} 項`, onOpen: () => addedFrom(insertInSiteOrder(items, chosenItems), `已從選材加入 ${chosenItems.length} 項。`) }] : []),
    ...(later === 'failed' || laterCount > 0 ? [{ label: '之後再做的', note: laterCount > 0 ? `${laterCount} 項` : undefined, onOpen: () => setSheet('later' as const) }] : []),
    ...(addsFromMeasurements && spaces.length > 0 ? [{ label: '丈量', note: starting ? `${spaces.length} 個空間` : undefined, onOpen: () => setSheet('measured' as const) }] : []),
    ...listSources,
    ...(bundles && bundles.length > 0 ? [{ label: '套組', note: starting ? `${bundles.length} 組` : undefined, onOpen: () => setSheet('bundle' as const) }] : []),
  ]
  const sources: ItemSource[] = [...otherSources, ...(pastQuotes && pastQuotes.length > 0 ? [{ label: '過去的案件', onOpen: () => openPast(null) }] : [])]
  const shownList = typeof sheet === 'object' ? lists.find(({ list }) => list === sheet) : undefined

  const menuActions: ItemAction[] = [
    ...menu,
    ...(sectionsOf(items).length > 1 ? [{ label: '工種順序', onSelect: () => openSheetSettled('order') }] : []),
    ...(long && !searching && !desk ? [{ label: showAll ? '一次只展開一個工種' : '全部展開', onSelect: toggleShowAll }] : []),
    ...(canSaveBundle ? [{ label: '存成套組', onSelect: () => openSheetSettled('saveBundle') }] : []),
  ]

  function toggleShowAll() {
    setShowAll(!showAll)
    setFoldedSections([])
  }

  function openSheetSettled(next: Sheet) {
    commit(settled())
    setOpenKey(null)
    setNotice('')
    setSheet(next)
  }

  function applyPaste(next: DraftItem[], done: PasteUndo) {
    onChange(next)
    removal.forget()
    setPasted(done)
    if (done.added.length > 0) {
      land(done.added, next, '')
    }
  }

  function sayStuck(key: string, offset: 1 | -1) {
    const item = items.find((candidate) => candidate.key === key)
    if (item) {
      setStuck({ key, items, text: `已是${sectionOf(item)}${offset < 0 ? '第一項' : '最後一項'}` })
    }
  }

  function forgetNotes() {
    removal.forget()
    setPasted(null)
    setNotice('')
  }

  const undoButton = undoable && (
    <button type="button" className="button button--quiet button--small" aria-label="復原帶入的項目" onClick={() => undoBroughtIn(undoable)}>
      復原
    </button>
  )

  const addButton = (
    <button type="button" className="button items-editor__add-button" onClick={() => openAdd(searching && shownGroups.length === 0 ? query.trim() : '')}>
      ＋ 加項目
    </button>
  )

  function barNote() {
    if (undoable && !openItem) {
      return <DeskNote text={undoable.text}>{undoButton}</DeskNote>
    }
    return notice && <DeskNote text={notice} />
  }

  function deskNotes() {
    const status = pasted?.status(items)
    const isStuck = stuck?.items === items && stuck.key === workingKey
    if (isStuck) {
      return (
        <DeskNote text={stuck.text}>
          {sectionsOf(items).length > 1 && (
            <button type="button" className="button button--quiet button--small" onClick={() => setSheet('order')}>
              移動整個工種
            </button>
          )}
        </DeskNote>
      )
    }
    if (!pasted || !status) {
      return removal.removedLabel ? <UndoNotice removal={removal} /> : (undoable || notice) && <DeskNote text={undoable?.text ?? notice}>{undoButton}</DeskNote>
    }
    const [bad] = status.bad
    return (
      <>
        <UndoNotice removal={removal} />
        <DeskNote text={status.text}>
          {bad && (bad.negative && onDiscount && status.bad.every(({ negative }) => negative) ? (
            <button type="button" className="button button--quiet button--small" onClick={onDiscount}>
              {discountHint} ›
            </button>
          ) : (
            <button type="button" className="button button--quiet button--small" onClick={() => revealCells(status.bad)}>
              去改
            </button>
          ))}
          <button
            type="button"
            className="button button--quiet button--small"
            aria-label="復原貼上"
            onClick={() => {
              onChange(pasted.undo(items))
              setPasted(null)
            }}
          >
            復原
          </button>
          <button type="button" className="button button--quiet button--small" aria-label="關閉貼上的提示" onClick={() => setPasted(null)}>
            ✕
          </button>
        </DeskNote>
      </>
    )
  }

  function footer(item: DraftItem) {
    const next = shownItems[shownItems.indexOf(item) + 1]
    const number = position.get(item.key)
    return (
      <>
        <button type="button" className="button button--secondary item-row__done" onClick={close}>
          完成這一項
        </button>
        {next ? (
          <button type="button" className="button button--secondary" onClick={() => showToFill(next, settled())}>
            下一項
          </button>
        ) : (
          <button type="button" className="button button--secondary" onClick={() => openAdd()}>
            ＋ 加項目
          </button>
        )}
        <ItemActionsMenu
          label={`第 ${number} 項其他動作`}
          actions={[
            { label: '上移', disabled: !canMove(items, item.key, -1), onSelect: () => onChange(moveInSection(items, item.key, -1)) },
            { label: '下移', disabled: !canMove(items, item.key, 1), onSelect: () => onChange(moveInSection(items, item.key, 1)) },
            { label: '複製一項', onSelect: () => duplicate(item) },
            { label: '刪除', danger: true, onSelect: () => remove(item) },
          ]}
        />
      </>
    )
  }

  function gapsOf(group: ItemGroup): string[] {
    return groupGaps(group, needsCheck ? group.items.filter(needsCheck).length : 0)
  }

  function row(item: DraftItem) {
    const open = openKey === item.key
    const number = position.get(item.key) ?? 0
    const flagged = needsCheck?.(item) ?? false
    const moving = open && heldNow !== null && item.trade.trim() !== '' && sectionOf(item) !== heldNow.section
    const states = [item.deduction && 'item-row--deduction', open && 'item-row--open', flagged && 'item-row--check', landed.includes(item.key) && 'item-row--landed'].filter(Boolean)
    return (
      <li key={item.key} className={['item-row', ...states].join(' ')}>
        <button type="button" className="item-row__summary" aria-expanded={open} onClick={() => (open ? close() : show(item.key, settled()))}>
          <span className="item-row__name">
            {item.name.trim() || `第 ${number} 項（未命名）`}
            {moving && <span className="badge">改到 {sectionOf(item)}</span>}
            {item.deduction && <span className="badge badge--warning">減項</span>}
            {flagged && <span className="badge badge--warning">請檢查數量</span>}
            {isUnpriced(item) && !open && <span className="badge badge--warning">未定價</span>}
            {lacksQuantity(item) && !open && <span className="badge badge--warning">未填數量</span>}
          </span>
          <Money amount={draftAmount(item)} />
          <span className="item-row__detail">
            {itemDetail(item, sourceOf(item))}
            {listDetailOf(item) && <span className="item-row__listed">{listDetailText(listDetailOf(item))}</span>}
          </span>
          <span className={open ? 'item-row__toggle item-row__toggle--open' : 'item-row__toggle'}>
            {open ? '收起 ' : <span className="visually-hidden">點開編輯</span>}
            <span aria-hidden="true">{open ? '▴' : '▾'}</span>
          </span>
        </button>
        {open && (
          <ItemForm
            item={item}
            position={number}
            catalog={catalog}
            units={quickUnits(catalog)}
            trades={tradeChoices(items, catalog)}
            rooms={[...spaces.map((space) => space.name), ...needSpaces]}
            otherItems={items}
            spaces={spaces}
            allowDeduction={allowDeduction}
            inheritedTrade={inherited?.key === item.key ? inherited.trade : ''}
            alert={fieldAlert?.key === item.key ? fieldAlert : null}
            nameFocus={nameFocus?.key === item.key ? nameFocus.seq : 0}
            footer={footer(item)}
            Facts={Facts}
            onUpdate={(patch) => update(item.key, patch)}
            onPickCatalog={(picked) => fillFromCatalog(item, picked)}
          />
        )}
      </li>
    )
  }

  const head = (long || desk || (menuActions.length > 0 && items.some((item) => item.name.trim()))) && (
    <div className="items-editor__head">
      {(!long || desk) && <h2>項目</h2>}
      {long && (
        <input className="input" type="search" aria-label="找項目" placeholder={`在 ${items.length} 項裡找項目、工種、空間`} value={query} onChange={(event) => search(event.target.value)} />
      )}
      {desk && (
        <button type="button" className="button button--small" onClick={() => openAdd(searching && shownGroups.length === 0 ? query.trim() : '')}>
          ＋ 加項目
        </button>
      )}
      {menuActions.length > 0 && <ItemActionsMenu label="項目清單的其他動作" actions={menuActions} bare />}
    </div>
  )

  const table = desk && (
    <>
      <DeskGrid
        grid={grid}
        items={items}
        groups={shownGroups.map(({ group, rows }) => ({ group, rows, gaps: gapsOf(group) }))}
        position={position}
        catalog={catalog}
        units={quickUnits(catalog)}
        trades={tradeChoices(items, catalog)}
        rooms={[...spaces.map((space) => space.name), ...needSpaces]}
        spaces={spaces}
        allowDeduction={allowDeduction}
        needsCheck={needsCheck}
        sourceOf={sourceOf}
        landed={landed}
        request={cellRequest}
        tools={head}
        empty={searching && shownGroups.length === 0 ? `報價裡沒有「${query.trim()}」` : ''}
        onChange={onChange}
        onPasted={applyPaste}
        onPickCatalog={fillFromCatalog}
        onDuplicate={duplicate}
        onRemove={remove}
        onWorkOn={setWorkingKey}
        onStuck={sayStuck}
        onTravel={forgetNotes}
        onDiscount={onDiscount}
      />
      {deskNote ? createPortal(deskNotes(), deskNote) : deskNotes()}
    </>
  )

  return (
    <div ref={root} className={desk ? 'items-editor items-editor--desk' : 'items-editor'}>
      {starting && <QuoteStart past={pastQuotes} sources={otherSources} onPast={openPast} onLibrary={() => openAdd()} onBlank={() => addBlank('')} />}
      {!desk && !starting && head}
      {desk ? (
        <div hidden={starting}>{table}</div>
      ) : starting ? null : (
        <>
          {shownGroups.map(({ group, rows }) => {
            const { section } = group
            const open = !headed || sectionOpen(section)
            const gaps = gapsOf(group)
            return (
              <section key={section} className="trade-group" aria-label={headed ? section : '項目'}>
                {headed && (
                  <h3 className="trade-group__head">
                    <button type="button" className="trade-group__toggle" aria-expanded={open} disabled={searching} onClick={(event) => toggleSection(section, event.currentTarget)}>
                      <span className="trade-group__name trade-name">
                        <TradeIconLater trade={section} />
                        <span>{section}</span>
                      </span>
                      <span className="trade-group__count">{searching ? `找到 ${rows.length} 項` : `${group.count} 項`}</span>
                      <Money amount={group.subtotal} />
                      <span className="trade-group__chevron" aria-hidden="true" />
                      {gaps.length > 0 && (
                        <span className="trade-group__gaps">
                          {gaps.map((gap) => (
                            <span key={gap} className="badge badge--warning">
                              {gap}
                            </span>
                          ))}
                        </span>
                      )}
                    </button>
                  </h3>
                )}
                {open && <ul className="trade-group__items">{rows.map(row)}</ul>}
                {undoSection === section && <UndoNotice removal={removal} />}
              </section>
            )
          })}
          {searching && shownGroups.length === 0 && <p className="empty">{`報價裡沒有「${query.trim()}」`}</p>}
          {!groups.some(({ section }) => section === undoSection) && <UndoNotice removal={removal} />}
          {bar?.add && !openItem && createPortal(addButton, bar.add)}
          {bar?.note && createPortal(barNote(), bar.note)}
          {!bar && (
            <div className={openItem && !notice ? 'items-editor__foot' : 'items-editor__foot items-editor__foot--held'}>
              {undoable && !openItem ? (
                <div className="notice notice--action items-editor__undo" role="status">
                  <span>{undoable.text}</span>
                  {undoButton}
                </div>
              ) : (
                notice && (
                  <p className="items-editor__notice" role="status">
                    {notice}
                  </p>
                )
              )}
              {!openItem && addButton}
              <p className="items-editor__total">
                合計 <Money amount={total} />
              </p>
            </div>
          )}
        </>
      )}
      {sheet === 'add' && (
        <AddItemsSheet
          items={items}
          sourceOf={sourceOf}
          session={session}
          sources={sources}
          startQuery={startQuery}
          onAdd={addFromCatalog}
          onUndo={undoAdd}
          onQuantity={(key, quantity) => update(key, { quantity })}
          onBlank={addBlank}
          onClose={finishAdding}
        />
      )}
      {sheet === 'bundle' && <BundlePicker known={bundles === 'failed' ? null : bundles} onPick={addBundle} onClose={() => setSheet(sheetBehind)} />}
      {sheet === 'past' && (
        <PastQuoteSheet
          caseId={caseId}
          known={pastQuotes === 'failed' ? null : pastQuotes}
          startWith={pastStart}
          items={items}
          areaPing={onAreaPing ? areaPing : null}
          spaces={onAreaPing ? spaces : noSpaces}
          onAreaPing={onAreaPing}
          onAdd={addPast}
          onClose={() => setSheet(sheetBehind)}
        />
      )}
      {sheet === 'later' && (
        <LaterItemsSheet
          caseId={caseId}
          known={later === 'failed' ? null : later}
          items={items}
          onAdd={(added) => addedFrom(insertInSiteOrder(items, added), `已從「之後再做」加入 ${added.length} 項。`)}
          onClose={() => setSheet(sheetBehind)}
        />
      )}
      {sheet === 'measured' && <MeasuredItemsSheet spaces={spaces} items={items} onApply={(next, summary) => addedFrom(next, `已從丈量${summary}。`)} onClose={() => setSheet(sheetBehind)} />}
      {shownList?.listed && (
        <ListItemsSheet
          list={shownList.list}
          listed={shownList.listed}
          items={items}
          onApply={(next, summary) => addedFrom(next, `已從${shownList.list.name}${summary}。`)}
          onClose={() => setSheet(sheetBehind)}
        />
      )}
      {sheet === 'saveBundle' && (
        <SaveBundleSheet
          items={items}
          onSaved={(bundle) => {
            setSheet('none')
            setBundles((known) => (Array.isArray(known) ? [...known, bundle] : known))
            setNotice(`已存成套組「${bundle.name}」（${bundle.items.length} 項），可在項目庫頁管理。`)
          }}
          onClose={() => setSheet('none')}
        />
      )}
      {sheet === 'order' && <TradeOrderSheet items={items} onChange={onChange} onClose={() => setSheet('none')} />}
    </div>
  )
}

export default LineItemsEditor
