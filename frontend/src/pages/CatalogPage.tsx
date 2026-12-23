import { useEffect, useEffectEvent, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CatalogInput, CatalogItem } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CatalogItemForm from '../components/CatalogItemForm.tsx'
import ErrorText from '../components/ErrorText.tsx'
import CatalogPrice from '../components/CatalogPrice.tsx'
import CatalogPriceAdjust from '../components/CatalogPriceAdjust.tsx'
import LibrarySwitch from '../components/LibrarySwitch.tsx'
import PageHeader from '../components/PageHeader.tsx'
import QuoteBundleManager from '../components/QuoteBundleManager.tsx'
import StarterCatalogButton from '../components/StarterCatalogButton.tsx'
import { useLatestRequest } from '../lib/useLatestRequest.ts'
import { type RowKey, useRowEditors } from '../lib/useRowEditors.ts'
import RowEditor from '../components/RowEditor.tsx'


function CatalogPage() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<CatalogItem[]>([])
  const [error, setError] = useState('')
  const rows = useRowEditors()
  const [loaded, setLoaded] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [notice, setNotice] = useState('')
  const [onlyUnpriced, setOnlyUnpriced] = useState(false)
  const [confirmingBulk, setConfirmingBulk] = useState(false)
  const startRequest = useLatestRequest()

  const showListed = useEffectEvent((listed: CatalogItem[]) => {
    setItems((current) => [...current.filter((item) => rows.isOpen(item.id) && !listed.some(({ id }) => id === item.id)), ...listed])
    setLoaded(true)
  })

  useEffect(() => {
    const timer = setTimeout(() => {
      const isLatest = startRequest()
      api
        .listCatalog(query)
        .then((listed) => {
          if (isLatest()) {
            showListed(listed)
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

  async function save(row: RowKey, action: () => Promise<CatalogItem>): Promise<boolean> {
    try {
      const saved = await action()
      startRequest()
      setItems((current) => (current.some((item) => item.id === saved.id) ? current.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...current]))
      rows.close(row)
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
      rows.close(id)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function deleteUnpriced() {
    try {
      const { deleted } = await api.deleteUnpricedCatalog()
      startRequest()
      setItems((current) => current.filter((item) => item.unitPrice > 0 || item.useCount > 0))
      setNotice(`已刪除 ${deleted} 個未定價項目`)
      setConfirmingBulk(false)
      setOnlyUnpriced(false)
      setError('')
      setReloadKey((key) => key + 1)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const unpriced = items.filter((item) => item.unitPrice === 0)
  const filtering = onlyUnpriced && unpriced.length > 0
  const adding = rows.isOpen('new')
  const shown = filtering ? items.filter((item) => item.unitPrice === 0 || rows.isOpen(item.id)) : items
  const deletable = unpriced.filter((item) => item.useCount === 0).length
  const kept = unpriced.length - deletable

  return (
    <main className="page page--with-bar">
      <PageHeader title="項目庫" />
      <LibrarySwitch />
      <p className="hint">報價或變更單送出時，用到的項目和單價會自動存進來。</p>
      <QuoteBundleManager />
      {items.some((item) => item.unitPrice > 0) && <CatalogPriceAdjust onAdjusted={starterAdded} />}
      <input className="input" type="search" aria-label="搜尋項目庫" placeholder="搜尋工種、項目、品牌" value={query} onChange={(e) => setQuery(e.target.value)} />
      {unpriced.length > 0 && (
        <div className="chip-row" role="group" aria-label="篩選項目庫">
          <button
            type="button"
            className={`chip-link${filtering ? ' chip-link--active' : ''}`}
            aria-pressed={filtering}
            onClick={() => {
              setOnlyUnpriced(!filtering)
              setConfirmingBulk(false)
            }}
          >
            未定價（{unpriced.length}）
          </button>
        </div>
      )}
      <ErrorText message={error} />
      {!adding && (
        <button type="button" className="button button--secondary button--block" onClick={() => rows.open('new')}>
          ＋ 新增項目
        </button>
      )}
      <RowEditor rows={rows} row="new">
        <CatalogItemForm submitLabel="加入項目庫" onSubmit={(input: CatalogInput) => save('new', () => api.createCatalogItem(input))} onCancel={() => rows.close('new')} />
      </RowEditor>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {loaded && items.length === 0 && !error && !adding && (
        <p className="empty">{query.trim() ? `找不到「${query.trim()}」。` : '項目庫還是空的。先加入常用項目範本，報價時點選就好，不用每項手打；之後送出的報價也會自動存進來。'}</p>
      )}
      {loaded && items.length === 0 && !query.trim() && !error && !adding && (
        <StarterCatalogButton prominent onAdded={starterAdded} onError={setError} />
      )}
      {filtering && <p className="hint">未定價項目加入報價後，送出前要填單價。</p>}
      {shown.length > 0 && (
        <ul className="group">
          {shown.map((item) =>
            rows.isOpen(item.id) ? (
              <li key={item.id} className="group__item">
                <RowEditor rows={rows} row={item.id}>
                  <CatalogItemForm
                    initial={item}
                    framed={false}
                    submitLabel="儲存"
                    onSubmit={(input) => save(item.id, () => api.updateCatalogItem(item.id, input))}
                    onCancel={() => rows.close(item.id)}
                    onDelete={() => handleDelete(item.id)}
                  />
                </RowEditor>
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
                    onClick={() => rows.open(item.id)}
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
      {filtering && !query.trim() && deletable > 0 && (
        <div className="stack">
          {confirmingBulk ? (
            <>
              <p className="notice notice--warning" role="status">
                刪除 {deletable} 個還沒用過的未定價項目？{kept > 0 ? `用過的 ${kept} 項會保留。` : ''}之後需要可以再「補上常用項目範本」。
              </p>
              <div className="button-row button-row--split">
                <button type="button" className="button button--secondary" onClick={() => setConfirmingBulk(false)}>
                  不刪了
                </button>
                <button type="button" className="button button--danger" onClick={() => void deleteUnpriced()}>
                  確定刪除
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="button button--danger-text button--block" onClick={() => setConfirmingBulk(true)}>
              刪除這些未定價項目
            </button>
          )}
        </div>
      )}
      {items.length > 0 && !query.trim() && !filtering && <StarterCatalogButton onAdded={starterAdded} onError={setError} />}
      <AppNav />
    </main>
  )
}

export default CatalogPage
