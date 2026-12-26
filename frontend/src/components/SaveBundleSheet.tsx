import { useState, type FormEvent } from 'react'
import type { QuoteBundle } from '../api/types.ts'
import { toLineItems, type DraftItem } from '../lib/items.ts'
import ErrorText from './ErrorText.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { catalogApi } from '../api/catalog.ts'
import { errorMessage } from '../api/request.ts'

const maxBundleItems = 60

type Props = {
  items: DraftItem[]
  onSaved: (bundle: QuoteBundle) => void
  onClose: () => void
}

function bundleCandidates(items: DraftItem[]): DraftItem[] {
  return items.filter((item) => !item.deduction && item.name.trim())
}

function SaveBundleSheet({ items, onSaved, onClose }: Props) {
  const candidates = bundleCandidates(items)
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { form } = useKeepTyping({ value: name, what: '要存成的套組' })
  const skipped = items.length - candidates.length
  const trades = [...new Set(candidates.map((item) => item.trade.trim()).filter(Boolean))]
  const allSelected = candidates.length > 0 && candidates.every((item) => selected.has(item.key))

  function selectAll() {
    setSelected(allSelected ? new Set() : new Set(candidates.slice(0, maxBundleItems).map((item) => item.key)))
  }

  function tradeSelected(trade: string): boolean {
    return candidates.filter((item) => item.trade.trim() === trade).every((item) => selected.has(item.key))
  }

  function toggleTrade(trade: string) {
    const keys = candidates.filter((item) => item.trade.trim() === trade).map((item) => item.key)
    const next = new Set(selected)
    if (tradeSelected(trade)) {
      keys.forEach((key) => next.delete(key))
    } else {
      keys.forEach((key) => next.add(key))
    }
    setSelected(next)
  }

  function toggle(key: string, checked: boolean) {
    const next = new Set(selected)
    if (checked) {
      next.add(key)
    } else {
      next.delete(key)
    }
    setSelected(next)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const chosen = candidates.filter((item) => selected.has(item.key))
    if (chosen.length > maxBundleItems) {
      setError(`一個套組最多 ${maxBundleItems} 項`)
      return
    }
    const { items: lineItems, error: conversionError } = toLineItems(chosen)
    if (conversionError) {
      setError(conversionError)
      return
    }
    setBusy(true)
    try {
      onSaved(await catalogApi.createQuoteBundle({ name: name.trim(), items: lineItems }))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉存成套組" onClick={onClose} />
      <form ref={form} className="sheet" role="dialog" aria-modal="true" aria-label="存成套組" onSubmit={submit}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">存成套組</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            取消
          </button>
        </div>
        <label className="field">
          <span>套組名稱</span>
          <input className="input" value={name} maxLength={30} placeholder="例：浴室翻新" onChange={(event) => setName(event.target.value)} autoFocus />
        </label>
        <p className="hint">
          數量會當作下次加入時的預設值。{skipped > 0 ? `減項和沒有名稱的項目不會存（${skipped} 項）。` : ''}
        </p>
        <div className="unit-picks" role="group" aria-label="快速勾選">
          <button type="button" className="chip-link" onClick={selectAll}>
            {allSelected ? '全不選' : '全選'}
          </button>
          {trades.map((trade) => (
            <button
              key={trade}
              type="button"
              className={`chip-link${tradeSelected(trade) ? ' chip-link--active' : ''}`}
              aria-pressed={tradeSelected(trade)}
              onClick={() => toggleTrade(trade)}
            >
              {trade}
            </button>
          ))}
        </div>
        <ul className="group">
          {candidates.map((item) => (
            <li key={item.key} className="group__item">
              <label className="checkbox">
                <input type="checkbox" checked={selected.has(item.key)} onChange={(event) => toggle(item.key, event.target.checked)} />
                <span>
                  {item.trade && <span className="badge">{item.trade}</span>} {item.name} <span className="muted">{item.quantity} {item.unit}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <ErrorText message={error} />
        <button type="submit" className="button button--primary button--block" disabled={busy || !name.trim() || selected.size === 0}>
          存成套組（{selected.size} 項）
        </button>
      </form>
    </>
  )
}

export default SaveBundleSheet
