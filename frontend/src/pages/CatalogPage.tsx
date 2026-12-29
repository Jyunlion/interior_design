import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CatalogInput, CatalogItem, CatalogPriceChange } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CatalogItemSheet from '../components/CatalogItemSheet.tsx'
import { type CatalogMark, CatalogRows, CatalogTrades } from '../components/CatalogList.tsx'
import CatalogPriceAdjust from '../components/CatalogPriceAdjust.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LibrarySwitch from '../components/LibrarySwitch.tsx'
import LoadedPart from '../components/LoadedPart.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PriceNewsBar from '../components/priceCheck/PriceNewsBar.tsx'
import QuoteBundleManager from '../components/QuoteBundleManager.tsx'
import StarterCatalogButton from '../components/StarterCatalogButton.tsx'
import { catalogGroupKey, catalogGroups, catalogRowId, recentlyUsed, searchCatalog } from '../lib/catalogList.ts'
import { revealWhenSettled } from '../lib/reveal.ts'
import { useLatestRequest } from '../lib/useLatestRequest.ts'
import { rememberPrices } from '../lib/pendingPrices.ts'
import type { CatalogView } from '../lib/catalogGrid.ts'
import { deskPart } from '../lib/deskPart.ts'
import type { CatalogDeskProps } from '../components/desk/CatalogDesk.tsx'
import type { SaveCatalogItem } from '../components/desk/CatalogGridRow.tsx'
import '../styles/catalog.css'
import '../styles/chip-strip.css'
import '../styles/library-find.css'
import '../styles/list-cards.css'
import { catalogApi } from '../api/catalog.ts'
import { errorMessage } from '../api/request.ts'

type Editing = { item: CatalogItem | null; place: string }

const useCatalogDesk = deskPart<CatalogDeskProps>(() => import('../components/desk/CatalogDesk.tsx'))

const recentCount = 6
const smallCatalog = 12

const tradePlace = (item: CatalogItem) => `trade-${catalogGroupKey(item)}`
const movedPrice = (before: CatalogItem, after: CatalogItem) => ({ id: after.id, oldPrice: before.unitPrice, newPrice: after.unitPrice, oldCost: before.unitCost, newCost: after.unitCost })
const isUnpriced = (item: CatalogItem) => item.unitPrice === 0

const sampleRows: SketchRow[] = [
  { name: '平釘天花板', detail: '木作・坪', end: 'NT$ 3,800' },
  { name: '浴室壁磚鋪貼', detail: '泥作・坪', end: 'NT$ 6,500' },
  { name: '新增插座', detail: '水電・個', end: 'NT$ 2,200' },
]

function CatalogPage() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<CatalogItem[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [mark, setMark] = useState<CatalogMark | null>(null)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const [loaded, setLoaded] = useState(false)
  const [notice, setNotice] = useState('')
  const [onlyUnpriced, setOnlyUnpriced] = useState(false)
  const [confirmingBulk, setConfirmingBulk] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const startRequest = useLatestRequest()
  const desk = useCatalogDesk()
  const [view, setView] = useState<CatalogView>('all')
  const [priceEdits, setPriceEdits] = useState(0)

  function notePrices(changes: Parameters<typeof rememberPrices>[0]) {
    rememberPrices(changes)
    setPriceEdits((count) => count + 1)
  }

  const load = useCallback(() => {
    const isLatest = startRequest()
    catalogApi
      .wholeCatalog()
      .then((listed) => {
        if (isLatest()) {
          setItems(listed)
          setLoaded(true)
        }
      })
      .catch((failure) => isLatest() && setError(errorMessage(failure)))
  }, [startRequest])

  useEffect(load, [load])

  function reloaded(message: string) {
    setNotice(message)
    setError('')
    load()
  }

  function adjusted(changes: CatalogPriceChange[]) {
    notePrices(changes)
    setNotice('')
    setError('')
    load()
  }

  function close() {
    const at = editing
    setEditing(null)
    setError('')
    const opener = at?.item ? document.getElementById(catalogRowId(at.place, at.item.id)) : addButton.current
    opener?.focus({ preventScroll: true })
  }

  async function save(input: CatalogInput): Promise<boolean> {
    if (!editing) {
      return false
    }
    const { item, place } = editing
    try {
      const saved = item ? await catalogApi.updateCatalogItem(item.id, input) : await catalogApi.createCatalogItem(input)
      const savedPlace = desk ? 'desk' : item && !place.startsWith('trade-') ? place : tradePlace(saved)
      const known = items.some(({ id }) => id === saved.id)
      if (item) {
        notePrices([movedPrice(item, saved)])
      }
      setItems((current) => (known ? current.map((one) => (one.id === saved.id ? saved : one)) : [saved, ...current]))
      setMark({ id: saved.id, place: savedPlace, text: item ? '已儲存' : '已加入' })
      setToggled((current) => (savedPlace === tradePlace(saved) ? { ...current, [catalogGroupKey(saved)]: true } : current))
      if (!item) {
        setQuery('')
        setOnlyUnpriced(false)
        setView({ trade: catalogGroupKey(saved) })
      }
      close()
      if (loaded) {
        startRequest()
      } else {
        load()
      }
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const saveInPlace: SaveCatalogItem = async (id, input) => {
    try {
      const saved = await catalogApi.updateCatalogItem(id, input)
      startRequest()
      notePrices(items.filter((one) => one.id === id).map((before) => movedPrice(before, saved)))
      setItems((current) => current.map((one) => (one.id === id ? saved : one)))
      return { saved }
    } catch (failure) {
      return { error: errorMessage(failure) }
    }
  }

  async function handleDelete(id: number) {
    try {
      await catalogApi.deleteCatalogItem(id)
      startRequest()
      setItems((current) => current.filter((item) => item.id !== id))
      setEditing(null)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function deleteUnpriced() {
    try {
      const { deleted } = await catalogApi.deleteUnpricedCatalog()
      setConfirmingBulk(false)
      setOnlyUnpriced(false)
      reloaded(`已刪除 ${deleted} 個未定價項目`)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  useEffect(() => {
    const row = mark ? document.getElementById(catalogRowId(mark.place, mark.id)) : null
    row?.focus({ preventScroll: true })
    return row ? revealWhenSettled(row) : undefined
  }, [mark])

  const unpriced = items.filter(isUnpriced)
  const filtering = onlyUnpriced && unpriced.length > 0
  const searching = query.trim() !== ''
  const pool = filtering ? unpriced : items
  const found = useMemo(() => searchCatalog(pool, query), [pool, query])
  const recent = filtering || items.length <= smallCatalog ? [] : recentlyUsed(items, recentCount)
  const groups = catalogGroups(pool)
  const openAtFirst = filtering || items.length <= smallCatalog || groups.length === 1
  const isOpen = (key: string) => toggled[key] ?? openAtFirst
  const deletable = unpriced.filter((item) => item.useCount === 0).length
  const kept = unpriced.length - deletable
  const edit = (item: CatalogItem, place: string) => setEditing({ item, place })

  function search(text: string) {
    setQuery(text)
    setView('all')
  }

  function showView(next: CatalogView) {
    setOnlyUnpriced(next === 'unpriced')
    setConfirmingBulk(false)
    setView(next === 'unpriced' ? 'all' : next)
  }

  const findRow = (
    <div className="library-find">
      <input className="input" type="search" aria-label="搜尋項目庫" placeholder="搜尋工種、項目、品牌" value={query} onChange={(e) => search(e.target.value)} />
      <button ref={addButton} type="button" className="button button--secondary" onClick={() => setEditing({ item: null, place: '' })}>
        ＋ 新增項目
      </button>
    </div>
  )
  const bulkDelete = filtering && !searching && deletable > 0 && (
    <div className="stack">
      {confirmingBulk ? (
        <>
          <p className="notice notice--warning" role="status">
            刪除 {deletable} 個還沒用過的未定價項目？{kept > 0 ? `用過的 ${kept} 項會保留。` : ''}之後需要可以再「補上常用項目範本」。
          </p>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={() => setConfirmingBulk(false)}>
              不刪了
            </button>
            <button type="button" className="button button--danger" onClick={() => void deleteUnpriced()}>
              確定刪除
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="button button--danger-text button--block" onClick={() => setConfirmingBulk(true)}>
          刪除這些未定價項目
        </button>
      )}
    </div>
  )
  const tools = (
    <>
      <QuoteBundleManager />
      {items.some((item) => item.unitPrice > 0) && <CatalogPriceAdjust onAdjusted={adjusted} />}
      {items.length > 0 && <StarterCatalogButton onAdded={reloaded} onError={setError} />}
      <p className="hint">報價或變更單送出時，用到的項目和單價會自動存進來。比這裡便宜的不會改這裡，要降價請直接在這裡改。</p>
    </>
  )
  const priceNews = !editing && <PriceNewsBar key={priceEdits} />
  const sheet = editing && (
    <CatalogItemSheet
      key={editing.item?.id ?? 'new'}
      item={editing.item}
      error={error}
      onSubmit={save}
      onDelete={() => editing.item && void handleDelete(editing.item.id)}
      onClose={close}
    />
  )

  if (desk && !(loaded && items.length === 0)) {
    return (
      <main className="page page--with-bar page--wide desk catalog-desk">
        <PageHeader title="報價項目庫" />
        <LibrarySwitch />
        {desk === 'loading' || (!loaded && !error) ? (
          <p className="muted">載入中…</p>
        ) : (
          <LoadedPart
            part={desk}
            with={{
              items,
              view: filtering ? 'unpriced' : view,
              query,
              find: findRow,
              tools: <div className="stack catalog-tools">{tools}</div>,
              notices: (
                <>
                  {!editing && <ErrorText message={error} />}
                  {notice && (
                    <p className="notice" role="status">
                      {notice}
                    </p>
                  )}
                  {bulkDelete}
                </>
              ),
              onView: showView,
              onSave: saveInPlace,
              onOpen: edit,
            }}
          />
        )}
        {priceNews}
        {sheet}
        <AppNav />
      </main>
    )
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="報價項目庫" />
      <LibrarySwitch />
      {findRow}
      {unpriced.length > 0 && (
        <div className="chip-strip" role="group" aria-label="篩選項目庫">
          <button
            type="button"
            className={`chip-link${filtering ? ' chip-link--active' : ''}`}
            aria-pressed={filtering}
            onClick={() => {
              setOnlyUnpriced(!filtering)
              setConfirmingBulk(false)
              setToggled({})
            }}
          >
            未定價（{unpriced.length}）
          </button>
        </div>
      )}
      {!editing && <ErrorText message={error} />}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {!loaded && !error && items.length === 0 && <p className="muted">載入中…</p>}
      {loaded && items.length === 0 && !error && (
        <EmptySketch title="項目庫還是空的" rows={sampleRows} action={<StarterCatalogButton prominent onAdded={reloaded} onError={setError} />} />
      )}
      {filtering && <p className="hint">未定價項目加入報價後，送出前要填單價。</p>}
      {searching && items.length > 0 && (found.length > 0 ? <CatalogRows key={query} place="found" items={found} mark={mark} withTrade onEdit={edit} /> : <p className="empty">找不到「{query.trim()}」。</p>)}
      {!searching && (
        <>
          {recent.length > 0 && (
            <section className="stack" aria-label="最近用過">
              <h2 className="section-title">最近用過</h2>
              <CatalogRows place="recent" items={recent} mark={mark} withTrade onEdit={edit} />
            </section>
          )}
          {recent.length > 0 && <h2 className="section-title">依工種</h2>}
          <CatalogTrades groups={groups} isOpen={isOpen} onToggle={(key) => setToggled({ ...toggled, [key]: !isOpen(key) })} mark={mark} onEdit={edit} />
        </>
      )}
      {bulkDelete}
      <div className="stack catalog-tools" hidden={searching || filtering}>
        {tools}
      </div>
      {priceNews}
      {sheet}
      <AppNav />
    </main>
  )
}

export default CatalogPage
