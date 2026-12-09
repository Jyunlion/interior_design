import { useState } from 'react'
import type { CatalogItem } from '../api/types.ts'
import { blankItem, draftAmount, fromCatalog, type DraftItem } from '../lib/items.ts'
import CatalogPicker from './CatalogPicker.tsx'
import Money from './Money.tsx'

type Props = {
  items: DraftItem[]
  onChange: (items: DraftItem[]) => void
  allowDeduction?: boolean
}

function LineItemsEditor({ items, onChange, allowDeduction = false }: Props) {
  const [picking, setPicking] = useState(false)
  const total = items.reduce((sum, item) => sum + draftAmount(item), 0)

  function update(key: string, patch: Partial<DraftItem>) {
    onChange(items.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  }

  function remove(key: string) {
    onChange(items.filter((item) => item.key !== key))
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

  function addBlank() {
    const lastTrade = items.at(-1)?.trade ?? ''
    onChange([...items, blankItem(lastTrade)])
  }

  function addFromCatalog(item: CatalogItem) {
    onChange([...items, fromCatalog(item)])
    setPicking(false)
  }

  return (
    <div className="items-editor">
      {items.map((item, index) => (
        <fieldset key={item.key} className={`item-card${item.deduction ? ' item-card--deduction' : ''}`}>
          <legend className="item-card__legend">
            第 {index + 1} 項 · <Money amount={draftAmount(item)} />
          </legend>
          <div className="grid-2">
            <label className="field">
              <span>工種</span>
              <input className="input" value={item.trade} placeholder="木作、水電…" onChange={(e) => update(item.key, { trade: e.target.value })} />
            </label>
            <label className="field">
              <span>單位</span>
              <input className="input" value={item.unit} onChange={(e) => update(item.key, { unit: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span>項目名稱</span>
            <input className="input" value={item.name} onChange={(e) => update(item.key, { name: e.target.value })} />
          </label>
          <div className="grid-2">
            <label className="field">
              <span>數量</span>
              <input className="input" inputMode="decimal" value={item.quantity} onChange={(e) => update(item.key, { quantity: e.target.value })} />
            </label>
            <label className="field">
              <span>單價（元）</span>
              <input className="input" inputMode="numeric" value={item.unitPrice} onChange={(e) => update(item.key, { unitPrice: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span>品牌／型號／規格</span>
            <input className="input" value={item.brandModel} placeholder="避免寫「同級品」" onChange={(e) => update(item.key, { brandModel: e.target.value })} />
          </label>
          <label className="field">
            <span>備註</span>
            <input className="input" value={item.note} onChange={(e) => update(item.key, { note: e.target.value })} />
          </label>
          <div className="button-row">
            {allowDeduction && (
              <label className="checkbox">
                <input type="checkbox" checked={item.deduction} onChange={(e) => update(item.key, { deduction: e.target.checked })} />
                減項
              </label>
            )}
            <button type="button" className="button button--small" onClick={() => move(index, -1)} aria-label={`第 ${index + 1} 項上移`}>
              ↑
            </button>
            <button type="button" className="button button--small" onClick={() => move(index, 1)} aria-label={`第 ${index + 1} 項下移`}>
              ↓
            </button>
            <button type="button" className="button button--small button--danger-text" onClick={() => remove(item.key)}>
              刪除
            </button>
          </div>
        </fieldset>
      ))}
      <div className="button-row">
        <button type="button" className="button" onClick={() => setPicking(true)}>
          從項目庫加入
        </button>
        <button type="button" className="button button--secondary" onClick={addBlank}>
          新增空白項目
        </button>
      </div>
      <p className="items-editor__total">
        合計 <Money amount={total} />
      </p>
      {picking && <CatalogPicker onPick={addFromCatalog} onClose={() => setPicking(false)} />}
    </div>
  )
}

export default LineItemsEditor
