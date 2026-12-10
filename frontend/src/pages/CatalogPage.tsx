import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CatalogItem } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'

function CatalogPage() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<CatalogItem[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .listCatalog(query)
        .then(setItems)
        .catch((failure) => setError(errorMessage(failure)))
    }, 200)
    return () => clearTimeout(timer)
  }, [query])

  async function handleDelete(id: number) {
    try {
      await api.deleteCatalogItem(id)
      setItems(items.filter((item) => item.id !== id))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="項目庫" />
      <p className="hint">報價或變更單送出時，用到的項目會自動存進來，單價更新為最近一次。</p>
      <input className="input" type="search" aria-label="搜尋項目庫" placeholder="搜尋工種、項目、品牌" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ErrorText message={error} />
      {items.length === 0 && !error && (
        <p className="empty">{query.trim() ? `找不到「${query.trim()}」。` : '項目庫還是空的。第一份報價送出後就會有內容。'}</p>
      )}
      {items.length > 0 && (
        <ul className="group">
          {items.map((item) => (
            <li key={item.id} className="group__link">
              <span className="group__main">
                <span className="group__title">{item.name}</span>
                <span className="muted">
                  {[item.trade, item.unit, item.brandModel].filter(Boolean).join('，')}，用過 {item.useCount} 次
                </span>
              </span>
              <span className="group__aside">
                <Money amount={item.unitPrice} />
                <button type="button" className="button button--small button--danger-text" onClick={() => handleDelete(item.id)} aria-label={`刪除 ${item.name}`}>
                  刪除
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <AppNav />
    </main>
  )
}

export default CatalogPage
