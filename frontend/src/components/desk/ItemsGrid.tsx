import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ClipboardEvent, type DragEvent, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import type { CatalogItem, Measurement } from '../../api/types.ts'
import {
  addRowTo,
  afterEnter,
  amountText,
  cellPatch,
  cellText,
  gridFieldNames,
  gridFields,
  moveBeside,
  moveToTrade,
  renameSection,
  rowBeside,
  shiftRow,
  tidyCell,
  type GridField,
  type GridPlace,
} from '../../lib/itemGrid.ts'
import { gridAction } from '../../lib/gridKeys.ts'
import type { ItemGroup } from '../../lib/itemGroups.ts'
import { blankItem, draftAmount, insertInSiteOrder, sectionOf, type DraftItem, type ItemField } from '../../lib/items.ts'
import { itemSpaceChoices, measuredSpace } from '../../lib/itemSpaces.ts'
import { addPasted, belowHeader, fillCells, hasOwnTrade, isSure, parseTable, pasteBase, pasteTarget, pasteUndo, readLines, readSetup, type PasteBase, type PasteSetup, type PasteUndo } from '../../lib/pasteItems.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import MeasurementPicker from '../MeasurementPicker.tsx'
import GridRow, { type RowAct } from './GridRow.tsx'
import MarginCell from './MarginCell.tsx'
import PasteSheet from './PasteSheet.tsx'
import TradeSheet from './TradeSheet.tsx'
import '../../styles/items-grid.css'

export type CellRequest = GridPlace & { seq: number; alert: ItemField | null }

export type ItemsGridProps = {
  items: DraftItem[]
  groups: { group: ItemGroup; rows: DraftItem[]; gaps: string[] }[]
  position: Map<string, number>
  catalog: CatalogItem[]
  units: string[]
  trades: string[]
  rooms: string[]
  spaces: Measurement[]
  allowDeduction: boolean
  needsCheck?: (item: DraftItem) => boolean
  landed: string[]
  request: CellRequest | null
  tools: ReactNode
  empty: string
  onChange: (items: DraftItem[]) => void
  onPasted: (items: DraftItem[], done: PasteUndo) => void
  onPickCatalog: (item: DraftItem, picked: CatalogItem) => void
  onDuplicate: (item: DraftItem) => void
  onRemove: (item: DraftItem) => void
  onWorkOn: (key: string) => void
}

type TradeTarget = { row: DraftItem } | { section: string } | 'new'

type Pasting = { table: string[][]; setup: PasteSetup; base: PasteBase }

const columnClass: Record<GridField, string> = {
  name: 'items-grid__col--name',
  brandModel: 'items-grid__col--spec',
  note: 'items-grid__col--note',
  space: 'items-grid__col--space',
  quantity: 'items-grid__col--quantity',
  unit: 'items-grid__col--unit',
  unitPrice: 'items-grid__col--price',
  unitCost: 'items-grid__col--price',
}

const numberFields: GridField[] = ['quantity', 'unitPrice', 'unitCost']

const roomyQuery = '(min-width: 1400px)'

function isRoomy(): boolean {
  return window.matchMedia?.(roomyQuery).matches ?? true
}

function onWidthChange(listener: () => void): () => void {
  const media = window.matchMedia?.(roomyQuery)
  media?.addEventListener('change', listener)
  return () => media?.removeEventListener('change', listener)
}

function placeOf(target: EventTarget): GridPlace | null {
  const cell = target instanceof HTMLInputElement ? target.closest<HTMLElement>('[data-field]') : null
  const row = cell?.closest<HTMLElement>('[data-row]')
  return cell && row ? { key: row.dataset.row ?? '', field: cell.dataset.field as GridField } : null
}

function useSame<T>(value: T): T {
  const text = JSON.stringify(value)
  return useMemo(() => JSON.parse(text) as T, [text])
}

function MeasureSheet({ item, spaces, onPick, onClose }: { item: DraftItem; spaces: Measurement[]; onPick: (patch: Partial<DraftItem>) => void; onClose: () => void }) {
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉帶入丈量" onClick={onClose} />
      <div ref={sheet} className="sheet sheet--short" role="dialog" aria-modal="true" aria-label={`${item.name.trim() || '這一項'}的數量`} tabIndex={-1}>
        <h2 className="sheet__title">{item.name.trim() || '這一項'}的數量</h2>
        <MeasurementPicker startsOpen spaces={spaces} unit={item.unit} onPick={(patch, measured) => onPick({ ...patch, space: measuredSpace(item.space, measured, spaces.map(({ name }) => name)) })} onClose={onClose} />
      </div>
    </>
  )
}

function ItemsGrid({ items, groups, position, catalog, units, trades, rooms, spaces, allowDeduction, needsCheck, landed, request, tools, empty, onChange, onPasted, onPickCatalog, onDuplicate, onRemove, onWorkOn }: ItemsGridProps) {
  const id = useId()
  const [showCost, setShowCost] = useState(false)
  const [costAskedBy, setCostAskedBy] = useState(0)
  const hasNote = items.some((item) => item.note.trim() !== '')
  const [showNote, setShowNote] = useState(hasNote)
  const [choosingTrade, setChoosingTrade] = useState<TradeTarget | null>(null)
  const [measuring, setMeasuring] = useState<DraftItem | null>(null)
  const [pasting, setPasting] = useState<Pasting | null>(null)
  const roomy = useSyncExternalStore(onWidthChange, isRoomy)
  const root = useRef<HTMLDivElement>(null)
  const wanted = useRef<GridPlace | null>(null)
  const answered = useRef(0)
  const atFocus = useRef<(GridPlace & { text: string }) | null>(null)
  const dragged = useRef<string | null>(null)
  const dropRow = useRef<HTMLElement | null>(null)

  if (hasNote && !showNote) {
    setShowNote(true)
  }
  if (request?.field === 'unitCost' && request.seq !== costAskedBy) {
    setCostAskedBy(request.seq)
    setShowCost(true)
  }
  const fields = useMemo(() => gridFields({ note: showNote && (roomy || !showCost), cost: showCost }), [showNote, showCost, roomy])
  const steadyRooms = useSame(itemSpaceChoices(items, '', rooms))
  const steadyUnits = useSame(units)
  const rows = groups.map(({ group, rows }) => ({ section: group.section, rows }))
  const beforeAmount = 1 + fields.indexOf('unitPrice') + 1
  const total = items.reduce((sum, item) => sum + draftAmount(item), 0)

  useEffect(() => {
    if (!request || answered.current === request.seq) {
      return
    }
    answered.current = request.seq
    focusCell(request)
  }, [request])

  useEffect(() => {
    if (wanted.current) {
      focusCell(wanted.current)
      wanted.current = null
    }
  })

  function focusCell({ key, field }: GridPlace) {
    const input = root.current?.querySelector<HTMLInputElement>(`[data-row="${key}"] [data-field="${field}"] input`)
    input?.focus()
    input?.select()
  }

  function change(next: DraftItem[], place?: GridPlace) {
    if (next === items) {
      if (place) {
        focusCell(place)
      }
      return
    }
    wanted.current = place ?? null
    onChange(next)
  }

  const update = useLatestCallback((key: string, patch: Partial<DraftItem>) => onChange(items.map((item) => (item.key === key ? { ...item, ...patch } : item))))

  const pickCatalog = useLatestCallback((key: string, picked: CatalogItem) => {
    const item = items.find((candidate) => candidate.key === key)
    if (item) {
      atFocus.current = null
      wanted.current = { key, field: 'quantity' }
      onPickCatalog(item, picked)
    }
  })

  const act = useLatestCallback((what: RowAct, key: string) => {
    const item = items.find((candidate) => candidate.key === key)
    if (!item) {
      return
    }
    const actions: Record<RowAct, () => void> = {
      up: () => change(shiftRow(items, key, -1)),
      down: () => change(shiftRow(items, key, 1)),
      trade: () => setChoosingTrade({ row: item }),
      measure: () => setMeasuring(item),
      deduction: () => update(key, { deduction: !item.deduction }),
      duplicate: () => onDuplicate(item),
      remove: () => onRemove(item),
    }
    actions[what]()
  })

  function addRow(section: string) {
    const added = addRowTo(items, section)
    change(added.items, { key: added.key, field: 'name' })
  }

  function press(event: KeyboardEvent) {
    const at = placeOf(event.target)
    const action = event.defaultPrevented || !at ? null : gridAction(event.nativeEvent)
    if (!at || !action) {
      return
    }
    if (action === 'restore') {
      const before = atFocus.current
      const item = items.find(({ key }) => key === at.key)
      if (before && item && before.key === at.key && before.field === at.field && cellText(item, at.field) !== before.text) {
        event.preventDefault()
        update(at.key, cellPatch(at.field, before.text, allowDeduction))
      }
      return
    }
    event.preventDefault()
    if (action === 'menu') {
      ;(event.target as HTMLElement).closest('tr')?.querySelector<HTMLElement>('.item-menu__trigger')?.click()
    } else if (action === 'moveUp' || action === 'moveDown') {
      change(shiftRow(items, at.key, action === 'moveUp' ? -1 : 1), at)
    } else if (action === 'next') {
      const target = afterEnter(rows, at.key)
      if (target && 'key' in target) {
        focusCell({ key: target.key, field: at.field })
      } else if (target) {
        addRow(target.addTo)
      }
    } else {
      const key = rowBeside(rows, at.key, action === 'up' ? -1 : 1)
      if (key) {
        focusCell({ key, field: at.field })
      }
    }
  }

  function enterCell(event: FocusEvent) {
    const at = placeOf(event.target)
    const item = at && items.find(({ key }) => key === at.key)
    if (item) {
      atFocus.current = { ...at, text: cellText(item, at.field) }
      onWorkOn(at.key)
    }
  }

  function leaveCell(event: FocusEvent) {
    const at = placeOf(event.target)
    const item = at && items.find(({ key }) => key === at.key)
    if (!item) {
      return
    }
    const text = cellText(item, at.field)
    const tidy = tidyCell(at.field, text)
    if (tidy !== text && at.field !== 'name') {
      update(at.key, cellPatch(at.field, tidy, allowDeduction))
    }
  }

  function pasteInto(event: ClipboardEvent) {
    const at = placeOf(event.target)
    if (!at) {
      return
    }
    const text = event.clipboardData.getData('text/plain')
    const table = parseTable(text)
    const target = pasteTarget(text, event.clipboardData.getData('text/html'), at.field, table)
    if (target === 'text') {
      return
    }
    event.preventDefault()
    if (target === 'fill') {
      const filled = fillCells({ items, rows: rows.flatMap((group) => group.rows), at, fields, table: belowHeader(table), allowDeduction })
      atFocus.current = null
      onPasted(filled.items, pasteUndo(filled.items, filled.pasted))
      return
    }
    const setup = readSetup(table)
    const base = pasteBase(items, at, allowDeduction)
    const lines = readLines(table, setup, base)
    if (isSure(table, setup, lines, base)) {
      addLines(lines.filter(({ kind }) => kind === 'item').map(({ item }) => item))
    } else {
      setPasting({ table, setup, base })
    }
  }

  function addLines(added: DraftItem[]) {
    const { items: next, pasted } = addPasted(items, added)
    setPasting(null)
    wanted.current = { key: added[0]?.key ?? '', field: 'name' }
    onPasted(next, pasteUndo(next, pasted))
  }

  function chooseTrade(trade: string) {
    const target = choosingTrade
    setChoosingTrade(null)
    if (target === 'new') {
      const listed = items.some((item) => sectionOf(item) === trade)
      const added = listed ? addRowTo(items, trade) : newTradeRow(trade)
      change(added.items, { key: added.key, field: 'name' })
    } else if (target && 'row' in target) {
      change(moveToTrade(items, target.row.key, trade), { key: target.row.key, field: 'name' })
    } else if (target) {
      onChange(renameSection(items, target.section, trade))
    }
  }

  function newTradeRow(trade: string) {
    const row = blankItem(trade)
    return { items: insertInSiteOrder(items, [row]), key: row.key }
  }

  function markDrop(row: HTMLElement | null, side: 'before' | 'after' = 'before') {
    if (dropRow.current && dropRow.current !== row) {
      delete dropRow.current.dataset.drop
    }
    dropRow.current = row
    if (row) {
      row.dataset.drop = side
    }
  }

  function dragOver(event: DragEvent) {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-row]')
    if (!dragged.current || !row || row.dataset.row === dragged.current) {
      markDrop(null)
      return
    }
    event.preventDefault()
    const box = row.getBoundingClientRect()
    markDrop(row, event.clientY > box.top + box.height / 2 ? 'after' : 'before')
  }

  function drop(event: DragEvent) {
    const target = dropRow.current
    if (dragged.current && target) {
      event.preventDefault()
      change(moveBeside(items, dragged.current, target.dataset.row ?? '', target.dataset.drop === 'after' ? 'after' : 'before'))
    }
    endDrag()
  }

  function endDrag() {
    markDrop(null)
    dragged.current = null
  }

  return (
    <div ref={root} className="items-desk">
      <div className="items-desk__tools">
        {tools}
        <div className="items-desk__columns">
          {!hasNote && (
            <button type="button" className={`chip-link${showNote ? ' chip-link--active' : ''}`} aria-pressed={showNote} onClick={() => setShowNote(!showNote)}>
              備註
            </button>
          )}
          <button type="button" className={`chip-link${showCost ? ' chip-link--active' : ''}`} aria-pressed={showCost} onClick={() => setShowCost(!showCost)}>
            成本與毛利
          </button>
        </div>
      </div>
      {groups.length === 0 && empty ? (
        <p className="empty">{empty}</p>
      ) : (
        <div className="items-desk__sheet">
          <table
            className={showCost ? 'items-grid items-grid--cost' : 'items-grid'}
            aria-label="項目表"
            onKeyDown={press}
            onFocus={enterCell}
            onBlur={leaveCell}
            onPaste={pasteInto}
            onDragStart={(event) => {
              dragged.current = (event.target as HTMLElement).closest<HTMLElement>('[data-row]')?.dataset.row ?? null
              event.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={dragOver}
            onDrop={drop}
            onDragEnd={endDrag}
          >
            <colgroup>
              <col className="items-grid__col--number" />
              {fields.slice(0, beforeAmount - 1).map((field) => (
                <col key={field} className={columnClass[field]} />
              ))}
              <col className="items-grid__col--amount" />
              {showCost && <col className="items-grid__col--price" />}
              {showCost && <col className="items-grid__col--margin" />}
              <col className="items-grid__col--actions" />
            </colgroup>
            <thead>
              <tr>
                <td />
                {fields.slice(0, beforeAmount - 1).map((field) => (
                  <th key={field} scope="col" className={numberFields.includes(field) ? 'items-grid__head--number' : undefined}>
                    {gridFieldNames[field]}
                  </th>
                ))}
                <th scope="col" className="items-grid__head--number">
                  小計
                </th>
                {showCost && (
                  <>
                    <th scope="col" className="items-grid__head--number items-grid__private">
                      成本單價
                    </th>
                    <th scope="col" className="items-grid__head--number items-grid__private">
                      毛利
                    </th>
                  </>
                )}
                <td />
              </tr>
            </thead>
            {groups.map(({ group, rows: shown, gaps }) => (
              <tbody key={group.section} aria-label={group.section}>
                <tr className="items-grid__trade">
                  <th scope="rowgroup" colSpan={beforeAmount}>
                    <button type="button" className="items-grid__trade-name" aria-label={`${group.section}，改工種`} onClick={() => setChoosingTrade({ section: group.section })}>
                      {group.section}
                    </button>
                    <span className="items-grid__count">{shown.length < group.items.length ? `找到 ${shown.length} 項` : `${group.count} 項`}</span>
                    <button type="button" className="items-grid__add" aria-label={`在${group.section}加一列`} onClick={() => addRow(group.section)}>
                      ＋ 加一列
                    </button>
                    {gaps.map((gap) => (
                      <span key={gap} className="badge badge--warning">
                        {gap}
                      </span>
                    ))}
                  </th>
                  <td className="items-grid__amount">
                    {amountText(group.subtotal)}
                  </td>
                  {showCost && <td />}
                  {showCost && <MarginCell rows={group.items} />}
                  <td />
                </tr>
                {shown.map((item) => (
                  <GridRow
                    key={item.key}
                    item={item}
                    id={`${id}-${item.key}`}
                    position={position.get(item.key) ?? 0}
                    first={group.items[0] === item}
                    last={group.items.at(-1) === item}
                    fields={fields}
                    catalog={catalog}
                    units={steadyUnits}
                    rooms={steadyRooms}
                    allowDeduction={allowDeduction}
                    measured={spaces.length > 0}
                    flagged={needsCheck?.(item) ?? false}
                    landed={landed.includes(item.key)}
                    alerted={request?.key === item.key ? request.alert : null}
                    onUpdate={update}
                    onPickCatalog={pickCatalog}
                    onAct={act}
                  />
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr>
                <td colSpan={2}>
                  <button type="button" className="items-grid__add" onClick={() => setChoosingTrade('new')}>
                    ＋ 加工種
                  </button>
                </td>
                <th scope="row" colSpan={beforeAmount - 2}>
                  合計
                </th>
                <td className="items-grid__amount">
                  {amountText(total)}
                </td>
                {showCost && <td />}
                {showCost && <MarginCell rows={items} />}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="items-desk__keys">
        <span>
          <kbd>Enter</kbd> 下一列
        </span>
        <span>
          <kbd>Alt</kbd>
          <kbd>↑</kbd>
          <kbd>↓</kbd> 移動這列
        </span>
        <span>
          <kbd>Shift</kbd>
          <kbd>F10</kbd> 更多動作
        </span>
        <span>可直接貼上 Excel 的表格</span>
      </p>
      {choosingTrade && (
        <TradeSheet
          title={choosingTrade === 'new' ? '加工種' : 'row' in choosingTrade ? `「${choosingTrade.row.name.trim() || '這一項'}」移到` : `「${choosingTrade.section}」整組改成`}
          current={choosingTrade === 'new' ? '' : 'row' in choosingTrade ? choosingTrade.row.trade.trim() : choosingTrade.section}
          choices={trades}
          onPick={chooseTrade}
          onClose={() => setChoosingTrade(null)}
        />
      )}
      {measuring && (
        <MeasureSheet
          item={measuring}
          spaces={spaces}
          onPick={(patch) => {
            update(measuring.key, patch)
            setMeasuring(null)
          }}
          onClose={() => setMeasuring(null)}
        />
      )}
      {pasting && <PasteSheet table={pasting.table} setup={pasting.setup} base={pasting.base} trades={trades} needsTrade={(setup, lines) => pasting.base.trade === '' && !hasOwnTrade(setup, lines)} onAdd={addLines} onClose={() => setPasting(null)} />}
    </div>
  )
}

export default ItemsGrid
