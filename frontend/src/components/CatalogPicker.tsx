import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { CatalogItem } from '../api/types.ts'
import CatalogPrice from './CatalogPrice.tsx'
import StarterCatalogButton from './StarterCatalogButton.tsx'

type Props = {
  onPick: (item: CatalogItem) => void
  onClose: () => void
}

function CatalogPicker({ onPick, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<CatalogItem[]>([])
  const [added, setAdded] = useState<Record<number, number>>({})
  const [loaded, setLoaded] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [notice, setNotice] = useState('')
  const addedCount = Object.values(added).reduce((sum, count) => sum + count, 0)

  function pick(item: CatalogItem) {
    onPick(item)
    setAdded({ ...added, [item.id]: (added[item.id] ?? 0) + 1 })
  }

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      api
        .listCatalog(query)
        .then((result) => {
          if (active) {
            setItems(result)
            setLoaded(true)
          }
        })
        .catch(() => {
          if (active) {
            setItems([])
            setLoaded(true)
          }
        })
    }, 200)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, reloadKey])

  function starterAdded(message: string) {
    setNotice(message)
    setReloadKey((key) => key + 1)
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉項目庫" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="從項目庫加入">
        <div className="sheet__header">
          <input
            className="input"
            type="search"
            aria-label="搜尋項目庫"
            placeholder="搜尋工種、項目、品牌"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoFocus
          />
          <button type="button" className={addedCount > 0 ? 'button button--primary' : 'button button--secondary'} onClick={onClose}>
            {addedCount > 0 ? `完成（${addedCount}）` : '關閉'}
          </button>
        </div>
        <p className="hint">{addedCount > 0 ? '可以繼續點選加入，選完按「完成」回報價改數量。' : '點選即加入，可以連續選多項。'}</p>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {!loaded ? null : items.length === 0 ? (
          query.trim() ? (
            <p className="empty">{`找不到「${query.trim()}」。關閉後按「新增空白項目」自己填。`}</p>
          ) : (
            <>
              <p className="empty">項目庫還是空的。加入常用項目範本後點選就好，不用每項手打；送出報價後，用過的項目也會自動存進來。</p>
              <StarterCatalogButton prominent onAdded={starterAdded} onError={setNotice} />
            </>
          )
        ) : (
          <ul className="group">
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" className="list__button" onClick={() => pick(item)}>
                  <span className="group__main">
                    <span className="group__title">
                      {item.name}
                      {added[item.id] && <span className="badge badge--paid">已加入{added[item.id] > 1 ? ` ×${added[item.id]}` : ''}</span>}
                    </span>
                    <span className="muted">{[item.trade, item.unit, item.brandModel].filter(Boolean).join('，')}</span>
                  </span>
                  <CatalogPrice amount={item.unitPrice} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

export default CatalogPicker
