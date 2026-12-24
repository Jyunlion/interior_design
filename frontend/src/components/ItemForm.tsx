import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { CatalogItem, Measurement } from '../api/types.ts'
import { grossMargin, withPercent } from '../lib/expenses.ts'
import { formatMoney, parseMoney } from '../lib/format.ts'
import { draftMargin, isUnpriced, itemProblem, lacksQuantity, type DraftItem, type ItemField } from '../lib/items.ts'
import { itemSpaceChoices, measuredSpace } from '../lib/itemSpaces.ts'
import { revealField } from '../lib/reveal.ts'
import ErrorText from './ErrorText.tsx'
import ItemNameField from './ItemNameField.tsx'
import ItemSpaceField from './ItemSpaceField.tsx'
import ItemTradeField from './ItemTradeField.tsx'
import MeasurementPicker from './MeasurementPicker.tsx'
import Money from './Money.tsx'
import MoneyField from './MoneyField.tsx'
import MoneyReading from './MoneyReading.tsx'

export type FieldAlert = { key: string; field: ItemField; seq: number }

type Props = {
  item: DraftItem
  position: number
  catalog: CatalogItem[]
  units: string[]
  trades: string[]
  rooms: string[]
  otherItems: DraftItem[]
  spaces: Measurement[]
  allowDeduction: boolean
  inheritedTrade: string
  alert: FieldAlert | null
  nameFocus: number
  footer: ReactNode
  onUpdate: (patch: Partial<DraftItem>) => void
  onPickCatalog: (picked: CatalogItem) => void
}

const fieldHints: Record<ItemField, string> = {
  name: '請填項目名稱；不需要這一項，按「⋯」刪除',
  unit: '請填單位',
  quantity: '數量要大於 0，最多三位小數',
  unitPrice: '單價要是整數元，免費贈送請填 0',
  unitCost: '成本單價要是整數元，不確定可以留空',
}

function fieldIssue(item: DraftItem, field: ItemField): string {
  if (field === 'unitPrice' && isUnpriced(item)) {
    return '送出前要填單價，免費贈送請填 0'
  }
  if (field === 'quantity' && lacksQuantity(item)) {
    return '請填這案的數量'
  }
  return itemProblem(item)?.field === field ? fieldHints[field] : ''
}

function extrasSummary(item: DraftItem): string {
  const parts: string[] = []
  if (item.brandModel.trim()) {
    parts.push(`規格：${item.brandModel.trim()}`)
  }
  if (item.note.trim()) {
    parts.push(`備註：${item.note.trim()}`)
  }
  const cost = parseMoney(item.unitCost ?? '')
  if ((item.unitCost ?? '').trim()) {
    parts.push(`成本 ${cost === null ? (item.unitCost ?? '').trim() : formatMoney(cost)}`)
  }
  return parts.join('・')
}

function ItemMargin({ item }: { item: DraftItem }) {
  const { revenue, cost } = draftMargin([item])
  if (cost <= 0 || revenue <= 0) {
    return null
  }
  const margin = grossMargin(revenue, cost)
  return (
    <p className={margin.amount < 0 ? 'item-row__margin text-danger' : 'item-row__margin'}>
      {withPercent('這項毛利', margin)} <Money amount={margin.amount} />
    </p>
  )
}

function ItemForm({ item, position, catalog, units, trades, rooms, otherItems, spaces, allowDeduction, inheritedTrade, alert, nameFocus, footer, onUpdate, onPickCatalog }: Props) {
  const [moreOverride, setMoreOverride] = useState<boolean | null>(null)
  const fields = useRef<Partial<Record<ItemField, HTMLInputElement | null>>>({})
  const revealedAlert = useRef(0)
  const moreOpen = moreOverride ?? alert?.field === 'unitCost'
  const extras = extrasSummary(item)
  const moreId = `item-more-${item.key}`
  const currentTrade = item.trade.trim()

  useEffect(() => {
    const input = alert && fields.current[alert.field]
    if (input && revealedAlert.current !== alert.seq) {
      revealedAlert.current = alert.seq
      revealField(input)
    }
  }, [alert, moreOpen])

  useEffect(() => {
    if (nameFocus > 0) {
      fields.current.name?.focus({ preventScroll: true })
    }
  }, [nameFocus])

  function bindField(field: ItemField) {
    return (input: HTMLInputElement | null) => {
      fields.current[field] = input
    }
  }

  function fieldError(field: ItemField): string {
    return alert?.field === field ? fieldIssue(item, field) : ''
  }

  function errorProps(field: ItemField) {
    return fieldError(field) ? { 'aria-invalid': true, 'aria-describedby': `item-${field}-error-${item.key}` } : {}
  }

  function fieldErrorText(field: ItemField) {
    return <ErrorText id={`item-${field}-error-${item.key}`} message={fieldError(field)} />
  }

  return (
    <fieldset className="item-row__form">
      <legend className="visually-hidden">第 {position} 項</legend>
      <ItemNameField
        itemKey={item.key}
        value={item.name}
        trade={item.trade}
        catalog={catalog}
        inputRef={bindField('name')}
        errorProps={errorProps('name')}
        onChange={(name) => onUpdate({ name })}
        onPick={onPickCatalog}
      />
      {fieldErrorText('name')}
      <div className={`item-row__numbers${allowDeduction ? ' item-row__numbers--deductible' : ''}`}>
        <label className="field">
          <span>數量</span>
          <input ref={bindField('quantity')} className="input" inputMode="decimal" value={item.quantity} {...errorProps('quantity')} onChange={(event) => onUpdate({ quantity: event.target.value })} />
        </label>
        <label className="field">
          <span>單位</span>
          <input ref={bindField('unit')} className="input" value={item.unit} {...errorProps('unit')} onChange={(event) => onUpdate({ unit: event.target.value })} />
        </label>
        <MoneyField label="單價（元）" inputRef={bindField('unitPrice')} value={item.unitPrice} {...errorProps('unitPrice')} onChange={(unitPrice) => onUpdate({ unitPrice })} />
        {allowDeduction && (
          <button
            type="button"
            className={`chip-link item-row__deduction${item.deduction ? ' chip-link--active' : ''}`}
            aria-pressed={item.deduction}
            onClick={() => onUpdate({ deduction: !item.deduction })}
          >
            減項
          </button>
        )}
      </div>
      {fieldErrorText('quantity')}
      {fieldErrorText('unit')}
      {fieldErrorText('unitPrice')}
      <MoneyReading text={item.unitPrice} explained={fieldError('unitPrice') !== ''} />
      <ItemMargin item={item} />
      <div className="item-row__units">
        {spaces.length > 0 && <MeasurementPicker spaces={spaces} unit={item.unit} onPick={(patch, measured) => onUpdate({ ...patch, space: measuredSpace(item.space, measured, spaces.map(({ name }) => name)) })} />}
        <div className="unit-picks" role="group" aria-label="常用單位">
          {units.map((unit) => (
            <button key={unit} type="button" className={`chip-link${item.unit.trim() === unit ? ' chip-link--active' : ''}`} aria-pressed={item.unit.trim() === unit} onClick={() => onUpdate({ unit })}>
              {unit}
            </button>
          ))}
        </div>
      </div>
      <ItemTradeField itemKey={item.key} value={item.trade} choices={trades} inherited={currentTrade !== '' && currentTrade === inheritedTrade} onChange={(trade) => onUpdate({ trade })} />
      <ItemSpaceField itemKey={item.key} value={item.space ?? ''} choices={itemSpaceChoices(otherItems, item.key, rooms)} onChange={(space) => onUpdate({ space })} />
      <button type="button" className="item-row__more" aria-expanded={moreOpen} aria-controls={moreOpen ? moreId : undefined} onClick={() => setMoreOverride(!moreOpen)}>
        <span className="item-row__more-label">更多（規格、備註、成本）</span>
        {!moreOpen && extras && <span className="item-row__more-summary">{extras}</span>}
      </button>
      {moreOpen && (
        <div id={moreId} className="item-row__extras">
          <label className="field">
            <span>品牌／型號／規格</span>
            <input className="input" value={item.brandModel} placeholder="避免寫「同級品」" onChange={(event) => onUpdate({ brandModel: event.target.value })} />
          </label>
          <label className="field">
            <span>備註</span>
            <input className="input" value={item.note} onChange={(event) => onUpdate({ note: event.target.value })} />
          </label>
          <MoneyField
            label="成本單價（元，只有你看得到）"
            inputRef={bindField('unitCost')}
            value={item.unitCost ?? ''}
            placeholder="工班或材料報價"
            {...errorProps('unitCost')}
            onChange={(unitCost) => onUpdate({ unitCost })}
          />
          {fieldErrorText('unitCost')}
          <MoneyReading text={item.unitCost ?? ''} explained={fieldError('unitCost') !== ''} />
        </div>
      )}
      <div className="item-row__finish">{footer}</div>
    </fieldset>
  )
}

export default ItemForm
