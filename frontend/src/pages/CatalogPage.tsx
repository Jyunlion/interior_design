import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CatalogItem } from '../api/types.ts'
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
    <main className="page">
      <PageHeader title="項目庫" backTo="/" />
      <p className="hint">報價或變更單送出時，用到的項目會自動存進來，單價更新為最近一次。</p>
      <input className="input" placeholder="搜尋" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ErrorText message={error} />
      <ul className="list">
        {items.map((item) => (
          <li key={item.id} className="row card">
            <span>
              <strong>{item.name}</strong>
              <span className="muted">
                {' '}
                {item.trade} · {item.unit}
                {item.brandModel && ` · ${item.brandModel}`} · 用過 {item.useCount} 次
              </span>
            </span>
            <span className="button-row">
              <Money amount={item.unitPrice} />
              <button type="button" className="button button--small button--danger-text" onClick={() => handleDelete(item.id)}>
                刪除
              </button>
            </span>
          </li>
        ))}
      </ul>
    </main>
  )
}

export default CatalogPage
