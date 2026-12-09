import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { CatalogItem } from '../api/types.ts'
import Money from './Money.tsx'

type Props = {
  onPick: (item: CatalogItem) => void
  onClose: () => void
}

function CatalogPicker({ onPick, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<CatalogItem[]>([])

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      api
        .listCatalog(query)
        .then((result) => {
          if (active) {
            setItems(result)
          }
        })
        .catch(() => {
          if (active) {
            setItems([])
          }
        })
    }, 200)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query])

  return (
    <div className="sheet" role="dialog" aria-label="從項目庫加入">
      <div className="sheet__header">
        <input
          className="input"
          placeholder="搜尋工種、項目、品牌"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoFocus
        />
        <button type="button" className="button button--secondary" onClick={onClose}>
          關閉
        </button>
      </div>
      {items.length === 0 ? (
        <p className="muted">項目庫還是空的。送出報價後，用過的項目會自動存進來。</p>
      ) : (
        <ul className="list">
          {items.map((item) => (
            <li key={item.id}>
              <button type="button" className="list__button" onClick={() => onPick(item)}>
                <span>
                  <strong>{item.name}</strong>
                  <span className="muted">
                    {' '}
                    {item.trade} · {item.unit}
                    {item.brandModel && ` · ${item.brandModel}`}
                  </span>
                </span>
                <Money amount={item.unitPrice} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default CatalogPicker
