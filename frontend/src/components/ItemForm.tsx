import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import type { CatalogItem, Measurement } from '../api/types.ts'
import { withPercent } from '../lib/expenses.ts'
import { formatMoney, parseMoney } from '../lib/format.ts'
import { fieldIssue, isBlankCell } from '../lib/itemIssues.ts'
import { draftMargin, lacksQuantity, usualPriceOf, type DraftItem, type ItemField } from '../lib/items.ts'
import { itemSpaceChoices, measuredSpace } from '../lib/itemSpaces.ts'
import { revealField } from '../lib/reveal.ts'
import ErrorText from './ErrorText.tsx'
import type { ItemFactsProps } from './ItemFacts.tsx'
import ItemNameField from './ItemNameField.tsx'
import ItemSpaceField from './ItemSpaceField.tsx'
import ItemTradeField from './ItemTradeField.tsx'
import MeasurementPicker from './MeasurementPicker.tsx'
import Money from './Money.tsx'
import MoneyField from './MoneyField.tsx'
import MoneyReading from './MoneyReading.tsx'
import { grossMargin } from '../lib/profitDrop.ts'
import SeenBy from './SeenBy.tsx'

export type FieldAlert = { key: string; field: ItemField; seq: number; unanswered?: boolean }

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
  Facts?: ComponentType<ItemFactsProps>
  onUpdate: (patch: Partial<DraftItem>) => void
  onPickCatalog: (picked: CatalogItem) => void
}

function extrasSummary(item: DraftItem): string {
  const parts: string[] = []
  if (item.brandModel.trim()) {
    parts.push(`規格：${item.brandModel.trim()}`)
  }
  if (item.note.trim()) {
    parts.push(`備註：${item.note.trim()}`)
  }
  return parts.join('・')
}

function costSummary(item: DraftItem): string {
  const typed = (item.unitCost ?? '').trim()
  const cost = parseMoney(typed)
  return typed && `成本 ${cost === null ? typed : formatMoney(cost)}`
}

function ItemMargin({ item }: { item: DraftItem }) {
  const { revenue, cost } = draftMargin([item])
  if (cost <= 0 || revenue <= 0) {
    return null
  }
  const margin = grossMargin(revenue, cost)
  return (
    <p className={margin.amount < 0 ? 'item-row__margin no-print text-danger' : 'item-row__margin no-print'}>
      {withPercent('這項毛利', margin)} <Money amount={margin.amount} />
    </p>
  )
}

function ItemForm({ item, position, catalog, units, trades, rooms, otherItems, spaces, allowDeduction, inheritedTrade, alert, nameFocus, footer, Facts, onUpdate, onPickCatalog }: Props) {
  const [moreOverride, setMoreOverride] = useState<boolean | null>(null)
  const fields = useRef<Partial<Record<ItemField, HTMLElement | null>>>({})
  const revealedAlert = useRef(0)
  const moreOpen = moreOverride ?? alert?.field === 'unitCost'
  const extras = extrasSummary(item)
  const cost = costSummary(item)
  const moreId = `item-more-${item.key}`
  const currentTrade = item.trade.trim()
  const tradeInherited = currentTrade !== '' && currentTrade === inheritedTrade
  const spaceChoices = itemSpaceChoices(otherItems, item.key, rooms)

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
    return (input: HTMLElement | null) => {
      fields.current[field] = input
    }
  }

  function fieldError(field: ItemField): string {
    return alert?.field === field && !(alert.unanswered && isBlankCell(item, field)) ? fieldIssue(item, field, allowDeduction) : ''
  }

  function errorProps(field: ItemField) {
    return fieldError(field) ? { 'aria-invalid': true, 'aria-describedby': `item-${field}-error-${item.key}` } : {}
  }

  function fieldErrorText(field: ItemField) {
    return <ErrorText id={`item-${field}-error-${item.key}`} message={fieldError(field)} />
  }

  const measurementPicker = spaces.length > 0 && (
    <MeasurementPicker spaces={spaces} unit={item.unit} onPick={(patch, measured) => onUpdate({ ...patch, space: measuredSpace(item.space, measured, spaces.map(({ name }) => name)) })} />
  )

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
      <div className={`item-row__numbers${allowDeduction ? ' item-row__numbers--deductible' : ''}${Facts ? ' item-row__numbers--unitless' : ''}`}>
        <label className="field">
          <span>數量</span>
          <input ref={bindField('quantity')} className={lacksQuantity(item) ? 'input input--unfilled' : 'input'} placeholder={lacksQuantity(item) ? '未填' : undefined} inputMode="decimal" value={item.quantity} {...errorProps('quantity')} onChange={(event) => onUpdate({ quantity: event.target.value })} />
        </label>
        {!Facts && (
          <label className="field">
            <span>單位</span>
            <input ref={bindField('unit')} className="input" value={item.unit} {...errorProps('unit')} onChange={(event) => onUpdate({ unit: event.target.value })} />
          </label>
        )}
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
      {usualPriceOf(item) > 0 && <p className="hint">只降給這位客人，平常 {formatMoney(usualPriceOf(item))}，項目庫不變。</p>}
      <ItemMargin item={item} />
      {Facts && (
        <Facts
          item={item}
          catalog={catalog}
          units={units}
          trades={trades}
          spaces={spaceChoices}
          inheritedTrade={tradeInherited}
          unitRef={bindField('unit')}
          unitError={errorProps('unit')}
          onUpdate={onUpdate}
        />
      )}
      {Facts && measurementPicker && <div className="item-row__units">{measurementPicker}</div>}
      {!Facts && (
        <>
          <div className="item-row__units">
            {measurementPicker}
            <div className="unit-picks" role="group" aria-label="常用單位">
              {units.map((unit) => (
                <button key={unit} type="button" className={`chip-link${item.unit.trim() === unit ? ' chip-link--active' : ''}`} aria-pressed={item.unit.trim() === unit} onClick={() => onUpdate({ unit })}>
                  {unit}
                </button>
              ))}
            </div>
          </div>
          <ItemTradeField itemKey={item.key} value={item.trade} choices={trades} inherited={tradeInherited} onChange={(trade) => onUpdate({ trade })} />
          <ItemSpaceField itemKey={item.key} value={item.space ?? ''} choices={spaceChoices} onChange={(space) => onUpdate({ space })} />
        </>
      )}
      <button type="button" className="item-row__more" aria-expanded={moreOpen} aria-controls={moreOpen ? moreId : undefined} onClick={() => setMoreOverride(!moreOpen)}>
        <span className="item-row__more-label">更多（規格、備註<span className="no-print">、成本</span>）</span>
        {!moreOpen && (extras || cost) && (
          <span className="item-row__more-summary">
            {extras}
            {cost && (
              <span className="no-print">
                {extras && '・'}
                {cost}
              </span>
            )}
          </span>
        )}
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
          <div className="private-part">
            <MoneyField
              label={
                <>
                  成本單價（元）
                  <SeenBy who="me" />
                </>
              }
              inputRef={bindField('unitCost')}
              value={item.unitCost ?? ''}
              placeholder="工班或材料報價"
              {...errorProps('unitCost')}
              onChange={(unitCost) => onUpdate({ unitCost })}
            />
            {fieldErrorText('unitCost')}
            <MoneyReading text={item.unitCost ?? ''} explained={fieldError('unitCost') !== ''} />
          </div>
        </div>
      )}
      <div className="item-row__finish">{footer}</div>
    </fieldset>
  )
}

export default ItemForm
