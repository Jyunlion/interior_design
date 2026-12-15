import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CatalogInput, CatalogItem } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CatalogItemForm from '../components/CatalogItemForm.tsx'
import ErrorText from '../components/ErrorText.tsx'
import CatalogPrice from '../components/CatalogPrice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import QuoteBundleManager from '../components/QuoteBundleManager.tsx'
import StarterCatalogButton from '../components/StarterCatalogButton.tsx'
import { useLatestRequest } from '../lib/useLatestRequest.ts'

type Editing = { kind: 'none' } | { kind: 'new' } | { kind: 'item'; id: number }

function CatalogPage() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<CatalogItem[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Editing>({ kind: 'none' })
  const [loaded, setLoaded] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [notice, setNotice] = useState('')
  const startRequest = useLatestRequest()

  useEffect(() => {
    const timer = setTimeout(() => {
      const isLatest = startRequest()
      api
        .listCatalog(query)
        .then((listed) => {
          if (isLatest()) {
            setItems(listed)
            setLoaded(true)
          }
        })
        .catch((failure) => isLatest() && setError(errorMessage(failure)))
    }, 200)
    return () => clearTimeout(timer)
  }, [query, reloadKey, startRequest])

  function starterAdded(message: string) {
    setNotice(message)
    setError('')
    setReloadKey((key) => key + 1)
  }

  async function save(action: () => Promise<CatalogItem>): Promise<boolean> {
    try {
      const saved = await action()
      startRequest()
      setItems((current) => [saved, ...current.filter((item) => item.id !== saved.id)])
      setEditing({ kind: 'none' })
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function handleDelete(id: number) {
    try {
      await api.deleteCatalogItem(id)
      startRequest()
      setItems((current) => current.filter((item) => item.id !== id))
      setEditing({ kind: 'none' })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const cancel = () => setEditing({ kind: 'none' })

  return (
    <main className="page page--with-bar">
      <PageHeader title="項目庫" />
      <p className="hint">報價或變更單送出時，用到的項目會自動存進來，單價更新為最近一次。也可以先建好常用項目，或在行情變動時直接改單價。</p>
      <QuoteBundleManager />
      <input className="input" type="search" aria-label="搜尋項目庫" placeholder="搜尋工種、項目、品牌" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ErrorText message={error} />
      {editing.kind !== 'new' && (
        <button type="button" className="button button--secondary button--block" onClick={() => setEditing({ kind: 'new' })}>
          ＋ 新增項目
        </button>
      )}
      {editing.kind === 'new' && (
        <CatalogItemForm submitLabel="加入項目庫" onSubmit={(input: CatalogInput) => save(() => api.createCatalogItem(input))} onCancel={cancel} />
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {loaded && items.length === 0 && !error && editing.kind !== 'new' && (
        <p className="empty">{query.trim() ? `找不到「${query.trim()}」。` : '項目庫還是空的。先加入常用項目範本，報價時點選就好，不用每項手打；之後送出的報價也會自動存進來。'}</p>
      )}
      {loaded && items.length === 0 && !query.trim() && !error && editing.kind !== 'new' && (
        <StarterCatalogButton prominent onAdded={starterAdded} onError={setError} />
      )}
      {items.length > 0 && (
        <ul className="group">
          {items.map((item) =>
            editing.kind === 'item' && editing.id === item.id ? (
              <li key={item.id} className="group__item">
                <CatalogItemForm
                  initial={item}
                  framed={false}
                  submitLabel="儲存"
                  onSubmit={(input) => save(() => api.updateCatalogItem(item.id, input))}
                  onCancel={cancel}
                  onDelete={() => handleDelete(item.id)}
                />
              </li>
            ) : (
              <li key={item.id} className="group__link">
                <span className="group__main">
                  <span className="group__title">{item.name}</span>
                  <span className="muted">
                    {[item.trade, item.unit, item.brandModel].filter(Boolean).join('，')}，用過 {item.useCount} 次
                  </span>
                </span>
                <span className="group__aside">
                  <CatalogPrice amount={item.unitPrice} />
                  <button
                    type="button"
                    className="button button--small button--quiet"
                    onClick={() => setEditing({ kind: 'item', id: item.id })}
                    aria-label={`編輯 ${item.name}`}
                  >
                    編輯
                  </button>
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      {items.length > 0 && !query.trim() && <StarterCatalogButton onAdded={starterAdded} onError={setError} />}
      <AppNav />
    </main>
  )
}

export default CatalogPage
