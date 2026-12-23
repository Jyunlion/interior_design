import MoneyField from './MoneyField.tsx'
import UndoNotice from './UndoNotice.tsx'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { api } from '../api/client.ts'
import type { CatalogItem, Measurement, QuoteBundle, QuoteBundleItems } from '../api/types.ts'
import { formatMoney, formatQuantity, parseMoney } from '../lib/format.ts'
import { quickUnits } from '../lib/units.ts'
import { appendReplacingBlanks, blankItem, draftAmount, duplicateItem, fromCatalog, isOrderedByTrade, isUnpriced, isUntouchedBlank, itemProblem, lacksQuantity, listDetailOf, listDetailText, orderByTrade, toDraftItems, type DraftItem, type ItemField } from '../lib/items.ts'
import { itemSpaceChoices, measuredSpace } from '../lib/itemSpaces.ts'
import { revealField } from '../lib/reveal.ts'
import BundlePicker from './BundlePicker.tsx'
import CatalogPicker from './CatalogPicker.tsx'
import ItemActionsMenu from './ItemActionsMenu.tsx'
import ItemNameField from './ItemNameField.tsx'
import ItemSpaceField from './ItemSpaceField.tsx'
import MeasuredItemsSheet from './MeasuredItemsSheet.tsx'
import MeasurementPicker from './MeasurementPicker.tsx'
import SaveBundleSheet from './SaveBundleSheet.tsx'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import MoneyReading from './MoneyReading.tsx'

export type LineItemsEditorHandle = {
  revealItem: (key: string, field: ItemField) => void
}

type Props = {
  items: DraftItem[]
  onChange: (items: DraftItem[]) => void
  allowDeduction?: boolean
  areaPing?: number
  needsCheck?: (item: DraftItem) => boolean
  spaces?: Measurement[]
  needSpaces?: string[]
  addsFromMeasurements?: boolean
  imports?: ReactNode
  editorRef?: Ref<LineItemsEditorHandle>
  restored?: boolean
}

function usedTrades(items: DraftItem[]): string[] {
  return [...new Set(items.map((item) => item.trade.trim()).filter(Boolean))]
}

function itemDetail(item: DraftItem): string {
  const price = parseMoney(item.unitPrice)
  const priceText = price === null ? (item.unitPrice.trim() ? '單價看不懂' : '未填單價') : formatMoney(price)
  const space = item.space?.trim() ? `${item.space.trim()}・` : ''
  return `${space}${item.quantity.trim() ? `${item.quantity} ${item.unit}` : `未填數量（${item.unit}）`} × ${priceText}${item.brandModel ? `，${item.brandModel}` : ''}`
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

function hasExtras(item: DraftItem): boolean {
  return [item.brandModel, item.note, item.unitCost ?? ''].some((value) => value.trim() !== '')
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

function LineItemsEditor({ items, onChange, allowDeduction = false, areaPing = 0, needsCheck, spaces = [], needSpaces = [], addsFromMeasurements = false, imports, editorRef, restored = false }: Props) {
  const [picking, setPicking] = useState(false)
  const [sheet, setSheet] = useState<'none' | 'addBundle' | 'saveBundle' | 'measured'>('none')
  const [notice, setNotice] = useState('')
  const [openKey, setOpenKey] = useState<string | null>(() => (restored ? null : (items.find((item) => !item.name.trim())?.key ?? null)))
  const [moreOverride, setMoreOverride] = useState<boolean | null>(null)
  const [units, setUnits] = useState<string[]>(() => quickUnits([]))
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [inherited, setInherited] = useState<{ key: string; trade: string } | null>(null)
  const catalogRequested = useRef(false)
  const revealOpen = useRef(false)
  const openRowRef = useRef<HTMLLIElement>(null)
  const doneButtonRef = useRef<HTMLButtonElement>(null)
  const fieldRefs = useRef<Partial<Record<ItemField, HTMLInputElement | null>>>({})
  const tradeInputRef = useRef<HTMLInputElement>(null)
  const focusName = useRef(false)
  const [fieldAlert, setFieldAlert] = useState<{ key: string; field: ItemField; seq: number } | null>(null)
  const revealedFieldAlert = useRef(0)
  const lastSpace = items.at(-1)?.space
  const rooms = spaces.map((space) => space.name)
  const total = items.reduce((sum, item) => sum + draftAmount(item), 0)

  useEffect(() => {
    if (openKey === null || catalogRequested.current) {
      return
    }
    catalogRequested.current = true
    api
      .listCatalog('')
      .then((catalog) => {
        if (Array.isArray(catalog)) {
          setUnits(quickUnits(catalog))
          setCatalog(catalog)
        }
      })
      .catch(() => undefined)
  }, [openKey])

  useEffect(() => {
    if (openKey === null || !revealOpen.current) {
      return
    }
    revealOpen.current = false
    revealOpenRow()
  }, [openKey])

  useEffect(() => {
    if (!fieldAlert || fieldAlert.key !== openKey || revealedFieldAlert.current === fieldAlert.seq) {
      return
    }
    const input = fieldRefs.current[fieldAlert.field]
    if (!input) {
      return
    }
    revealedFieldAlert.current = fieldAlert.seq
    revealField(input)
  }, [fieldAlert, openKey, moreOverride])

  useImperativeHandle(editorRef, () => ({
    revealItem(key: string, field: ItemField) {
      setFieldAlert((current) => ({ key, field, seq: (current?.seq ?? 0) + 1 }))
      if (openKey !== key) {
        openItem(key)
      }
      if (field === 'unitCost') {
        setMoreOverride(true)
      }
    },
  }))

  function revealOpenRow() {
    openRowRef.current?.scrollIntoView?.({ block: 'nearest' })
    doneButtonRef.current?.scrollIntoView?.({ block: 'nearest' })
    if (focusName.current) {
      focusName.current = false
      fieldRefs.current.name?.focus({ preventScroll: true })
    }
  }

  function bindField(field: ItemField) {
    return (input: HTMLInputElement | null) => {
      fieldRefs.current[field] = input
    }
  }

  function fieldError(item: DraftItem, field: ItemField): string {
    return fieldAlert?.key === item.key && fieldAlert.field === field ? fieldIssue(item, field) : ''
  }

  function errorProps(item: DraftItem, field: ItemField) {
    return fieldError(item, field) ? { 'aria-invalid': true, 'aria-describedby': `item-${field}-error-${item.key}` } : {}
  }

  function fieldErrorText(item: DraftItem, field: ItemField) {
    return <ErrorText id={`item-${field}-error-${item.key}`} message={fieldError(item, field)} />
  }

  const removal = useUndoableRemoval(items, onChange)

  function openItem(key: string | null) {
    revealOpen.current = key !== null
    if (inherited && key !== inherited.key) {
      setInherited(null)
    }
    setMoreOverride(null)
    setOpenKey(key)
  }

  function update(key: string, patch: Partial<DraftItem>) {
    onChange(items.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  }

  function remove(item: DraftItem) {
    removal.remove(item, item.name.trim() || (isUntouchedBlank(item) ? '' : '沒有名稱的項目'))
    openItem(null)
  }

  function move(index: number, offset: number) {
    const target = index + offset
    if (target < 0 || target >= items.length) {
      return
    }
    const next = [...items]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    onChange(next)
  }

  function append(item: DraftItem) {
    onChange([...items, item])
    openItem(item.key)
  }

  function duplicate(index: number) {
    const copy = duplicateItem(items[index])
    const next = [...items]
    next.splice(index + 1, 0, copy)
    onChange(next)
    openItem(copy.key)
  }

  function addBlank() {
    const untouched = items.find(isUntouchedBlank)
    if (untouched) {
      focusName.current = true
      if (openKey === untouched.key) {
        revealOpenRow()
      } else {
        openItem(untouched.key)
      }
      return
    }
    const trade = items.at(-1)?.trade.trim() ?? ''
    const item = { ...blankItem(trade), space: lastSpace }
    focusName.current = true
    append(item)
    setInherited(trade ? { key: item.key, trade } : null)
  }

  function pickOtherTrade(key: string) {
    update(key, { trade: '' })
    tradeInputRef.current?.focus()
  }

  function addFromCatalog(item: CatalogItem) {
    const added = { ...fromCatalog(item, areaPing), space: lastSpace }
    onChange(appendReplacingBlanks(items, [added]))
    openItem(added.key)
  }

  function fillFromCatalog(item: DraftItem, picked: CatalogItem) {
    const { trade, name, unit, quantity, unitPrice, brandModel, unitCost } = fromCatalog(picked, areaPing)
    const keepQuantity = item.quantity.trim() !== '' && item.quantity.trim() !== '1'
    update(item.key, { trade: trade.trim() ? trade : item.trade, name, unit, unitPrice, brandModel, unitCost, quantity: keepQuantity ? item.quantity : quantity })
  }

  function addBundle(bundle: QuoteBundle, expanded: QuoteBundleItems) {
    onChange(appendReplacingBlanks(items, toDraftItems(expanded.items)))
    openItem(null)
    setSheet('none')
    const refreshed = expanded.refreshed > 0 ? `，其中 ${expanded.refreshed} 項單價已更新為項目庫最新價` : ''
    setNotice(`已加入「${bundle.name}」${expanded.items.length} 項${refreshed}。點項目改數量。`)
  }

  function bundleSaved(bundle: QuoteBundle) {
    setSheet('none')
    setNotice(`已存成套組「${bundle.name}」（${bundle.items.length} 項），可在項目庫頁管理。`)
  }

  function addMeasured(next: DraftItem[], summary: string) {
    onChange(next)
    openItem(null)
    setSheet('none')
    setNotice(`已從丈量${summary}。`)
  }

  const canSaveBundle = items.some((item) => !item.deduction && item.name.trim())
  const tradeChoices = usedTrades(items)

  function tradeField(item: DraftItem) {
    const current = item.trade.trim()
    const keptPrevious = inherited?.key === item.key && current !== '' && current === inherited.trade
    const inputId = `item-trade-${item.key}`
    return (
      <div className={`trade-field${keptPrevious ? ' trade-field--inherited' : ''}`}>
        <div className="trade-field__head">
          <label htmlFor={inputId}>工種</label>
          {keptPrevious && <span className="trade-field__inherited">沿用上一項</span>}
        </div>
        {tradeChoices.length > 0 && (
          <div className="unit-picks" role="group" aria-label="換工種">
            {tradeChoices.map((trade) => (
              <button
                key={trade}
                type="button"
                className={`chip-link${current === trade ? ' chip-link--active' : ''}`}
                aria-pressed={current === trade}
                onClick={() => update(item.key, { trade })}
              >
                {trade}
              </button>
            ))}
            <button type="button" className="chip-link" onClick={() => pickOtherTrade(item.key)}>
              其他
            </button>
          </div>
        )}
        <input
          id={inputId}
          ref={tradeInputRef}
          className="input"
          value={item.trade}
          placeholder="拆除、水電、木作…"
          onChange={(e) => update(item.key, { trade: e.target.value })}
        />
      </div>
    )
  }

  return (
    <div className="items-editor">
      {items.length > 0 && (
        <ul className="group">
          {items.map((item, index) => {
            const open = openKey === item.key
            const moreOpen = open && (moreOverride ?? hasExtras(item))
            const moreId = `item-more-${item.key}`
            const flagged = needsCheck?.(item) ?? false
            const unpriced = isUnpriced(item)
            return (
              <li
                key={item.key}
                ref={open ? openRowRef : undefined}
                className={`item-row${item.deduction ? ' item-row--deduction' : ''}${open ? ' item-row--open' : ''}${flagged ? ' item-row--check' : ''}`}
              >
                <button
                  type="button"
                  className="item-row__summary"
                  aria-expanded={open}
                  onClick={() => openItem(open ? null : item.key)}
                >
                  <span className="item-row__name">
                    {item.trade && <span className="badge">{item.trade}</span>} {item.name.trim() || `第 ${index + 1} 項（未命名）`}
                    {item.deduction && <span className="badge badge--warning">減項</span>}
                    {flagged && <span className="badge badge--warning">請檢查數量</span>}
                    {unpriced && !open && <span className="badge badge--warning">未定價</span>}
                    {lacksQuantity(item) && !open && <span className="badge badge--warning">未填數量</span>}
                  </span>
                  <Money amount={draftAmount(item)} />
                  <span className="item-row__detail">
                    {itemDetail(item)}
                    {listDetailOf(item) && <span className="item-row__listed">{listDetailText(listDetailOf(item))}</span>}
                  </span>
                  {open ? (
                    <span className="item-row__toggle item-row__toggle--open">
                      收起 <span aria-hidden="true">︿</span>
                    </span>
                  ) : (
                    <span className="item-row__toggle">
                      <span className="visually-hidden">點開編輯</span>
                      <span aria-hidden="true">﹀</span>
                    </span>
                  )}
                </button>
                {open && (
                  <fieldset className="item-row__form">
                    <legend className="visually-hidden">第 {index + 1} 項</legend>
                    <ItemNameField
                      itemKey={item.key}
                      value={item.name}
                      trade={item.trade}
                      catalog={catalog}
                      inputRef={bindField('name')}
                      errorProps={errorProps(item, 'name')}
                      onChange={(name) => update(item.key, { name })}
                      onPick={(picked) => fillFromCatalog(item, picked)}
                    />
                    {fieldErrorText(item, 'name')}
                    {tradeField(item)}
                    <ItemSpaceField
                      itemKey={item.key}
                      value={item.space ?? ''}
                      choices={itemSpaceChoices(items, item.key, [...rooms, ...needSpaces])}
                      onChange={(space) => update(item.key, { space })}
                    />
                    <div className="grid-2">
                      <label className="field">
                        <span>數量</span>
                        <input
                          ref={bindField('quantity')}
                          className="input"
                          inputMode="decimal"
                          value={item.quantity}
                          {...errorProps(item, 'quantity')}
                          onChange={(e) => update(item.key, { quantity: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>單位</span>
                        <input ref={bindField('unit')} className="input" value={item.unit} {...errorProps(item, 'unit')} onChange={(e) => update(item.key, { unit: e.target.value })} />
                      </label>
                    </div>
                    {fieldErrorText(item, 'quantity')}
                    {fieldErrorText(item, 'unit')}
                    {spaces.length > 0 && <MeasurementPicker spaces={spaces} unit={item.unit} onPick={(patch, measured) => update(item.key, { ...patch, space: measuredSpace(item.space, measured, rooms) })} />}
                    <div className="unit-picks" role="group" aria-label="常用單位">
                      {units.map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          className={`chip-link${item.unit.trim() === unit ? ' chip-link--active' : ''}`}
                          aria-pressed={item.unit.trim() === unit}
                          onClick={() => update(item.key, { unit })}
                        >
                          {unit}
                        </button>
                      ))}
                    </div>
                    <div className="item-row__price">
                      <MoneyField
                        label="單價（元）"
                        inputRef={bindField('unitPrice')}
                        value={item.unitPrice}
                        {...errorProps(item, 'unitPrice')}
                        onChange={(unitPrice) => update(item.key, { unitPrice })}
                      />
                      {allowDeduction && (
                        <button
                          type="button"
                          className={`chip-link item-row__deduction${item.deduction ? ' chip-link--active' : ''}`}
                          aria-pressed={item.deduction}
                          onClick={() => update(item.key, { deduction: !item.deduction })}
                        >
                          減項
                        </button>
                      )}
                    </div>
                    {fieldErrorText(item, 'unitPrice')}
                    <MoneyReading text={item.unitPrice} explained={fieldError(item, 'unitPrice') !== ''} />
                    <button
                      type="button"
                      className="item-row__more"
                      aria-expanded={moreOpen}
                      aria-controls={moreOpen ? moreId : undefined}
                      onClick={() => setMoreOverride(!moreOpen)}
                    >
                      <span className="item-row__more-label">更多（規格、備註、成本）</span>
                      {!moreOpen && hasExtras(item) && <span className="item-row__more-summary">{extrasSummary(item)}</span>}
                    </button>
                    {moreOpen && (
                      <div id={moreId} className="item-row__extras">
                        <label className="field">
                          <span>品牌／型號／規格</span>
                          <input className="input" value={item.brandModel} placeholder="避免寫「同級品」" onChange={(e) => update(item.key, { brandModel: e.target.value })} />
                        </label>
                        <label className="field">
                          <span>備註</span>
                          <input className="input" value={item.note} onChange={(e) => update(item.key, { note: e.target.value })} />
                        </label>
                        <MoneyField
                          label="成本單價（元，只有你看得到）"
                          inputRef={bindField('unitCost')}
                          value={item.unitCost ?? ''}
                          placeholder="工班或材料報價"
                          {...errorProps(item, 'unitCost')}
                          onChange={(unitCost) => update(item.key, { unitCost })}
                        />
                        {fieldErrorText(item, 'unitCost')}
                        <MoneyReading text={item.unitCost ?? ''} explained={fieldError(item, 'unitCost') !== ''} />
                      </div>
                    )}
                    <div className="item-row__finish">
                      <button ref={doneButtonRef} type="button" className="button button--secondary item-row__done" onClick={() => openItem(null)}>
                        完成這一項
                      </button>
                      <ItemActionsMenu
                        label={`第 ${index + 1} 項其他動作`}
                        actions={[
                          { label: '上移', disabled: index === 0, onSelect: () => move(index, -1) },
                          { label: '下移', disabled: index === items.length - 1, onSelect: () => move(index, 1) },
                          { label: '複製一項', onSelect: () => duplicate(index) },
                          { label: '刪除', danger: true, onSelect: () => remove(item) },
                        ]}
                      />
                    </div>
                  </fieldset>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <UndoNotice removal={removal} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setPicking(true)}>
          從項目庫加入
        </button>
        <button type="button" className="button button--secondary" onClick={addBlank}>
          新增空白項目
        </button>
      </div>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setSheet('addBundle')}>
          加入套組
        </button>
        <button type="button" className="button button--secondary" disabled={!canSaveBundle} onClick={() => setSheet('saveBundle')}>
          存成套組
        </button>
      </div>
      {addsFromMeasurements && spaces.length > 0 && (
        <button type="button" className="button button--secondary button--block" onClick={() => setSheet('measured')}>
          從丈量一次加入多項
        </button>
      )}
      {imports}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {!isOrderedByTrade(items) && (
        <button type="button" className="button button--quiet" onClick={() => onChange(orderByTrade(items))}>
          依工種排列（業主看到的順序）
        </button>
      )}
      <p className="items-editor__total">
        合計 <Money amount={total} />
      </p>
      {areaPing > 0 && (
        <p className="hint">地坪、天花類的「坪」項目會先帶案件坪數 {formatQuantity(Math.round(areaPing * 1000))}，記得依實際範圍修改。</p>
      )}
      {picking && <CatalogPicker onPick={addFromCatalog} onClose={() => setPicking(false)} />}
      {sheet === 'addBundle' && <BundlePicker onPick={addBundle} onClose={() => setSheet('none')} />}
      {sheet === 'measured' && <MeasuredItemsSheet spaces={spaces} items={items} onApply={addMeasured} onClose={() => setSheet('none')} />}
      {sheet === 'saveBundle' && <SaveBundleSheet items={items} onSaved={bundleSaved} onClose={() => setSheet('none')} />}
    </div>
  )
}

export default LineItemsEditor
