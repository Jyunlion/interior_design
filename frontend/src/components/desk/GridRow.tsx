import { memo } from 'react'
import type { CatalogItem } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { amountText, cellIssue, cellPatch, cellText, checkedFields, gridFieldNames, isCheckedField, type GridField } from '../../lib/itemGrid.ts'
import { discountHint, fieldIssue, isNegative } from '../../lib/itemIssues.ts'
import { draftAmount, isUnpriced, lacksQuantity, listDetailOf, usualPriceOf, type DraftItem, type ItemField } from '../../lib/items.ts'
import { maxItemSpace } from '../../lib/itemSpaces.ts'
import ItemActionsMenu, { type ItemAction } from '../ItemActionsMenu.tsx'
import ItemNameField from '../ItemNameField.tsx'
import ChoiceCell from './ChoiceCell.tsx'
import MarginCell from './MarginCell.tsx'
import MoneyCell from './MoneyCell.tsx'
import { listDetailText } from '../../lib/tradeGroups.ts'

export type RowAct = 'up' | 'down' | 'trade' | 'measure' | 'deduction' | 'duplicate' | 'remove'

type Props = {
  item: DraftItem
  id: string
  position: number
  first: boolean
  last: boolean
  fields: GridField[]
  catalog: CatalogItem[]
  units: string[]
  rooms: string[]
  allowDeduction: boolean
  measured: boolean
  flagged: boolean
  quantityFrom: string
  landed: boolean
  alerted: ItemField | null
  onUpdate: (key: string, patch: Partial<DraftItem>) => void
  onPickCatalog: (key: string, picked: CatalogItem) => void
  onAct: (act: RowAct, key: string) => void
  onDiscount?: () => void
}

const noProps = {}
const noRef = () => undefined

function GridRow({ item, id, position, first, last, fields, catalog, units, rooms, allowDeduction, measured, flagged, quantityFrom, landed, alerted, onUpdate, onPickCatalog, onAct, onDiscount }: Props) {
  const { key } = item
  const issues = checkedFields.map((field) => ({ field, text: cellIssue(item, field, allowDeduction) })).filter(({ text }) => text)
  const alertText = alerted ? fieldIssue(item, alerted, allowDeduction) : ''
  const detail = listDetailOf(item)
  const usual = usualPriceOf(item)
  const notesId = `${id}-notes`
  const costIssues = [alerted === 'unitCost' && alertText, ...issues.filter(({ field }) => field === 'unitCost').map(({ text }) => text)]
  const messages = [...new Set([alertText, ...issues.map(({ text }) => text)].filter(Boolean))]
  const toDiscount = isNegative(item, 'unitPrice') || isNegative(item, 'quantity') ? onDiscount : undefined
  const actions: ItemAction[] = [
    { label: '上移', disabled: first, onSelect: () => onAct('up', key) },
    { label: '下移', disabled: last, onSelect: () => onAct('down', key) },
    { label: '換工種', onSelect: () => onAct('trade', key) },
    ...(measured ? [{ label: '帶入丈量', onSelect: () => onAct('measure', key) }] : []),
    ...(allowDeduction ? [{ label: item.deduction ? '改回加項' : '改成減項', onSelect: () => onAct('deduction', key) }] : []),
    { label: '複製一項', onSelect: () => onAct('duplicate', key) },
    { label: '刪除', danger: true, onSelect: () => onAct('remove', key) },
  ]

  function cell(field: GridField) {
    const label = `第 ${position} 項${gridFieldNames[field]}`
    const invalid = isCheckedField(field) && (issues.some((issue) => issue.field === field) || (alerted === field && alertText !== ''))
    const describedBy = invalid ? notesId : undefined
    const change = (text: string) => onUpdate(key, cellPatch(field, text, allowDeduction))
    if (field === 'name') {
      return (
        <ItemNameField
          itemKey={key}
          value={item.name}
          trade={item.trade}
          catalog={catalog}
          inputRef={noRef}
          errorProps={invalid ? { 'aria-invalid': true, 'aria-describedby': describedBy } : noProps}
          tableLabel={label}
          onChange={change}
          onPick={(picked) => onPickCatalog(key, picked)}
        />
      )
    }
    if (field === 'space' || field === 'unit') {
      return (
        <ChoiceCell
          id={`${id}-${field}`}
          label={label}
          value={cellText(item, field)}
          choices={field === 'space' ? rooms : units}
          maxLength={field === 'space' ? maxItemSpace : undefined}
          invalid={invalid}
          describedBy={describedBy}
          onChange={change}
        />
      )
    }
    if (field === 'unitPrice' || field === 'unitCost') {
      return <MoneyCell label={label} value={cellText(item, field)} placeholder={field === 'unitPrice' && isUnpriced(item) ? '未定價' : undefined} invalid={invalid} describedBy={describedBy} onChange={change} />
    }
    return (
      <input
        className={field === 'quantity' ? 'grid-cell grid-cell--number' : 'grid-cell'}
        inputMode={field === 'quantity' ? 'decimal' : undefined}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        value={cellText(item, field)}
        placeholder={field === 'quantity' && lacksQuantity(item) ? '未填' : undefined}
        onChange={(event) => change(event.target.value)}
      />
    )
  }

  function cellState(field: GridField): string | undefined {
    const missing = (field === 'unitPrice' && isUnpriced(item)) || (field === 'quantity' && (lacksQuantity(item) || flagged))
    return missing ? 'items-grid__cell--missing' : field === 'unitCost' ? 'no-print' : undefined
  }

  const inputs = fields.map((field) => (
    <td key={field} data-field={field} className={cellState(field)}>
      {cell(field)}
      {field === 'name' && (flagged || quantityFrom || item.deduction || detail || usual > 0 || messages.length > 0) && (
        <div id={notesId} className="items-grid__notes">
          {item.deduction && <span className="badge badge--warning">減項</span>}
          {flagged && <span className="badge badge--warning">請檢查數量</span>}
          {quantityFrom && <span className="items-grid__detail">數量是{quantityFrom === '整案坪數' ? quantityFrom : `${quantityFrom}算的`}</span>}
          {detail && <span className="items-grid__detail">{listDetailText(detail)}</span>}
          {usual > 0 && <span className="items-grid__detail no-print">只降給這位客人，平常 {formatMoney(usual)}</span>}
          {messages.map((text) => (
            <span key={text} className={['items-grid__issue', text === alertText && 'items-grid__issue--shown', costIssues.includes(text) && 'no-print'].filter(Boolean).join(' ')}>
              {toDiscount ? text.replace(`，${discountHint}`, '') : text}
            </span>
          ))}
          {toDiscount && (
            <button type="button" className={alertText ? 'items-grid__issue items-grid__issue--shown items-grid__fix' : 'items-grid__issue items-grid__fix'} onClick={toDiscount}>
              {discountHint} ›
            </button>
          )}
        </div>
      )}
    </td>
  ))
  const afterPrice = fields.indexOf('unitPrice') + 1

  return (
    <tr data-row={key} className={['items-grid__row', item.deduction && 'items-grid__row--deduction', landed && 'items-grid__row--landed'].filter(Boolean).join(' ')}>
      <th scope="row" className="items-grid__number" draggable title="拖曳換位置">
        <span className="visually-hidden">第 </span>
        {position}
        <span className="visually-hidden"> 項</span>
      </th>
      {inputs.slice(0, afterPrice)}
      <td className="items-grid__amount">
        {amountText(draftAmount(item))}
      </td>
      {inputs.slice(afterPrice)}
      {fields.includes('unitCost') && <MarginCell rows={[item]} />}
      <td className="items-grid__actions">
        <ItemActionsMenu label={`第 ${position} 項其他動作`} actions={actions} tabStop={false} bare />
      </td>
    </tr>
  )
}

export default memo(GridRow)
