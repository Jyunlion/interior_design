import { useState } from 'react'
import type { CatalogPriceChange } from '../api/types.ts'
import { marginMove, marginText } from '../lib/catalogAdjust.ts'
import { formatMoney } from '../lib/format.ts'
import { tradeLabel } from '../lib/priceAdjust.ts'

type Props = { changes: CatalogPriceChange[]; left: ReadonlySet<number>; onChange: (left: Set<number>) => void }

const searchFrom = 12

function step(name: string, before: number, after: number): string {
  return before === after ? `${name} ${formatMoney(after)}` : `${name} ${formatMoney(before)} → ${formatMoney(after)}`
}

function CatalogAdjustPicker({ changes, left, onChange }: Props) {
  const [query, setQuery] = useState('')
  const picked = changes.filter(({ id }) => !left.has(id))
  const wanted = query.trim().toLowerCase()
  const shown = wanted ? changes.filter(({ name, brandModel }) => `${name} ${brandModel}`.toLowerCase().includes(wanted)) : changes
  const clamped = picked.filter((change) => change.clamped).length
  const allPicked = picked.length === changes.length

  function toggle(id: number) {
    const next = new Set(left)
    if (!next.delete(id)) {
      next.add(id)
    }
    onChange(next)
  }

  return (
    <div className="stack">
      <div className="catalog-adjust__count">
        <p role="status">{allPicked ? `${changes.length} 項都會調` : `${changes.length} 項裡勾了 ${picked.length} 項`}</p>
        <button type="button" className="button button--quiet button--small" onClick={() => onChange(allPicked ? new Set(changes.map(({ id }) => id)) : new Set())}>
          {allPicked ? '全部不勾' : '全部勾選'}
        </button>
      </div>
      {clamped > 0 && <p className="notice notice--warning">有 {clamped} 項調降後低於 0 元，會變成 0 元，確認前請再檢查。</p>}
      {changes.length > searchFrom && <input className="input" type="search" aria-label="找要調的項目" placeholder="找項目、品牌" value={query} onChange={(event) => setQuery(event.target.value)} />}
      <ul className="catalog-adjust__list" aria-label="要調的項目">
        {shown.map((change) => {
          const move = marginMove([change])
          return (
            <li key={change.id}>
              <label className={`catalog-adjust__row${change.clamped ? ' catalog-adjust__row--clamped' : ''}`}>
                <input type="checkbox" checked={!left.has(change.id)} onChange={() => toggle(change.id)} />
                <span>
                  <span className="catalog-adjust__name">
                    <strong>{[change.name, change.brandModel].filter(Boolean).join(' ')}</strong> <span className="catalog-adjust__trade">{tradeLabel(change.trade)}</span>
                  </span>
                  <span className="muted">
                    {[(change.oldCost > 0 || change.newCost > 0) && step('成本', change.oldCost, change.newCost), step('售價', change.oldPrice, change.newPrice), move && marginText(move)].filter(Boolean).map((text) => (
                      <span key={String(text)}>{text}</span>
                    ))}
                  </span>
                </span>
              </label>
            </li>
          )
        })}
        {shown.length === 0 && <li className="hint">找不到「{query.trim()}」。</li>}
      </ul>
    </div>
  )
}

export default CatalogAdjustPicker
