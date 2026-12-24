import { type KeyboardEvent, type ReactNode, useCallback, useMemo, useState } from 'react'
import type { CatalogInput, CatalogItem } from '../../api/types.ts'
import { type CatalogField, catalogFieldNames, catalogFields, catalogRows, type CatalogView, sameView } from '../../lib/catalogGrid.ts'
import { catalogGroups } from '../../lib/catalogList.ts'
import { gridAction } from '../../lib/gridKeys.ts'
import { quickUnits } from '../../lib/units.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import MoreRows from '../MoreRows.tsx'
import CatalogGridRow, { type SaveCatalogItem } from './CatalogGridRow.tsx'
import '../../styles/items-grid.css'
import '../../styles/catalog-desk.css'

export type CatalogDeskProps = {
  items: CatalogItem[]
  view: CatalogView
  query: string
  find: ReactNode
  tools: ReactNode
  notices: ReactNode
  onView: (view: CatalogView) => void
  onSave: SaveCatalogItem
  onOpen: (item: CatalogItem, place: string) => void
}

type Kept = { before: CatalogItem; phase: 'saved' | 'undone' | 'failed' }

const firstRows = 100

const columnClass: Record<CatalogField, string | undefined> = {
  trade: 'items-grid__col--space',
  name: undefined,
  brandModel: 'items-grid__col--spec',
  unit: 'items-grid__col--unit',
  unitCost: 'items-grid__col--price',
  unitPrice: 'items-grid__col--price',
}

const inputOf = ({ trade, name, unit, unitPrice, brandModel, unitCost }: CatalogItem): CatalogInput => ({ trade, name, unit, unitPrice, brandModel, unitCost })

const cellOf = (target: EventTarget) => {
  const cell = (target as HTMLElement).closest<HTMLElement>('[data-field]')
  const row = cell?.closest<HTMLElement>('[data-row]')
  return cell && row ? { row, field: cell.dataset.field } : null
}

function CatalogDesk({ items, view, query, find, tools, notices, onView, onSave, onOpen }: CatalogDeskProps) {
  const [all, setAll] = useState(false)
  const [cost, setCost] = useState(false)
  const [unsaved, setUnsaved] = useState<number[]>([])
  const [kept, setKept] = useState<Kept | null>(null)
  const groups = useMemo(() => catalogGroups(items), [items])
  const trades = useMemo(() => groups.filter(({ key }) => key !== '').map(({ trade }) => trade), [groups])
  const units = useMemo(() => quickUnits(items), [items])
  const unpriced = items.filter(({ unitPrice }) => unitPrice === 0).length
  const rows = useMemo(() => catalogRows(items, view, query, unsaved), [items, view, query, unsaved])
  const showsTrade = typeof view !== 'object'
  const fields = useMemo(() => catalogFields({ trade: showsTrade, cost }), [showsTrade, cost])
  const shown = all ? rows : rows.filter(({ id }, at) => at < firstRows || unsaved.includes(id))

  const save = useLatestCallback(onSave)
  const open = useLatestCallback(onOpen)
  const saved = useCallback((before: CatalogItem) => setKept({ before, phase: 'saved' }), [])

  const hold = useCallback((id: number, typed: boolean) => setUnsaved((current) => (typed ? [...current, id] : current.filter((other) => other !== id))), [])

  async function undo() {
    if (kept) {
      const result = await onSave(kept.before.id, inputOf(kept.before))
      setKept({ before: kept.before, phase: 'saved' in result ? 'undone' : 'failed' })
    }
  }

  function press(event: KeyboardEvent<HTMLTableElement>) {
    const at = event.defaultPrevented ? null : cellOf(event.target)
    const action = at && gridAction(event.nativeEvent)
    if (!at || !action) {
      return
    }
    if (action === 'menu') {
      event.preventDefault()
      at.row.querySelector<HTMLElement>('.catalog-grid__open')?.click()
    } else if (action === 'up' || action === 'down' || action === 'next') {
      event.preventDefault()
      const beside = action === 'up' ? at.row.previousElementSibling : at.row.nextElementSibling
      const input = beside?.querySelector<HTMLInputElement>(`[data-field="${at.field}"] input`)
      if (input) {
        input.focus()
      } else if (action === 'next') {
        ;(event.target as HTMLElement).blur()
      }
    }
  }

  const choice = (label: string, count: number | null, to: CatalogView) => (
    <li key={typeof to === 'object' ? `trade-${to.trade}` : to}>
      <button
        type="button"
        className="catalog-views__view"
        aria-pressed={sameView(view, to)}
        onClick={() => {
          setAll(false)
          onView(to)
          window.scrollTo?.({ top: 0 })
        }}
      >
        <span>{label}</span>
        {count !== null && <span className="muted">{count}</span>}
      </button>
    </li>
  )

  return (
    <>
      <div className="desk__side">
        <ul className="catalog-views" aria-label="篩選項目庫">
          {choice('全部', items.length, 'all')}
          {items.some(({ lastUsedAt }) => lastUsedAt) && choice('最近用過', null, 'recent')}
          {unpriced > 0 && choice('未定價', unpriced, 'unpriced')}
          {groups.map(({ key, trade, items: listed }) => choice(trade, listed.length, { trade: key }))}
        </ul>
        {tools}
      </div>
      <div className="desk__main catalog-table">
        <div className="catalog-table__find">
          {find}
          <button type="button" className={`chip-link${cost ? ' chip-link--active' : ''}`} aria-pressed={cost} onClick={() => setCost(!cost)}>
            成本
          </button>
        </div>
        {notices}
        {rows.length === 0 ? (
          <p className="empty">{query.trim() ? `找不到「${query.trim()}」。` : '這裡沒有項目。'}</p>
        ) : (
          <table className="items-grid" aria-label="報價項目" onKeyDown={press}>
            <colgroup>
              {fields.map((field) => (
                <col key={field} className={columnClass[field]} />
              ))}
              <col className="catalog-grid__col--used" />
              <col className="items-grid__col--actions" />
            </colgroup>
            <thead>
              <tr>
                {fields.map((field) => (
                  <th key={field} scope="col" className={field === 'unitPrice' ? 'items-grid__head--number' : field === 'unitCost' ? 'items-grid__head--number items-grid__private' : undefined}>
                    {catalogFieldNames[field]}
                  </th>
                ))}
                <th scope="col" className="items-grid__head--number catalog-grid__used">
                  上次用
                </th>
                <td />
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => (
                <CatalogGridRow key={item.id} item={item} fields={fields} trades={trades} units={units} onSave={save} onSaved={saved} onTyped={hold} onOpen={open} />
              ))}
            </tbody>
          </table>
        )}
        {rows.length > firstRows && (
          <ul className="group">
            <MoreRows hidden={rows.length - firstRows} open={all} unit="項" onToggle={() => setAll(!all)} />
          </ul>
        )}
        <p className="catalog-table__kept" role="status">
          {kept && (
            <>
              {kept.phase === 'saved' ? `✓ 已儲存「${kept.before.name}」` : kept.phase === 'undone' ? `「${kept.before.name}」已改回原來的內容` : `「${kept.before.name}」還沒改回來，請再試一次`}
              {kept.phase !== 'undone' && (
                <button type="button" className="button button--quiet button--small" onClick={() => void undo()}>
                  復原
                </button>
              )}
            </>
          )}
        </p>
      </div>
    </>
  )
}

export default CatalogDesk
