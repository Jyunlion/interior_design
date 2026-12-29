import { useEffect, useRef, useState } from 'react'
import type { CatalogItem } from '../api/types.ts'
import type { AddSession } from '../lib/addSession.ts'
import { catalogListLimit, recentAndUsual, searchCatalog } from '../lib/catalogBrowse.ts'
import { lacksQuantity, type DraftItem } from '../lib/items.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import { useKeyboardInset } from '../lib/useKeyboardInset.ts'
import CatalogPrice from './CatalogPrice.tsx'
import LoadRetryNotice from './LoadRetryNotice.tsx'
import StarterCatalogButton from './StarterCatalogButton.tsx'
import '../styles/add-items.css'
import { catalogApi } from '../api/catalog.ts'

export type ItemSource = { label: string; note?: string; onOpen: () => void }

type Props = {
  items: DraftItem[]
  sourceOf: (item: DraftItem) => string
  session: AddSession
  sources: ItemSource[]
  startQuery: string
  onAdd: (item: CatalogItem) => void
  onUndo: (item: DraftItem) => void
  onQuantity: (key: string, quantity: string) => void
  onBlank: (name: string) => void
  onClose: () => void
}

type Found = { query: string; items: CatalogItem[] }

function AddItemsSheet({ items, sourceOf, session, sources, startQuery, onAdd, onUndo, onQuantity, onBlank, onClose }: Props) {
  const [query, setQuery] = useState(startQuery)
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [found, setFound] = useState<Found | null>(null)
  const [reloads, setReloads] = useState(0)
  const [starterNotice, setStarterNotice] = useState('')
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })
  useKeyboardInset(sheet)
  const list = useRef<HTMLDivElement>(null)
  const typed = query.trim()
  const partial = (catalog?.length ?? 0) >= catalogListLimit

  useEffect(() => {
    let active = true
    catalogApi
      .listCatalog('')
      .then((listed) => {
        if (active) {
          setCatalog(Array.isArray(listed) ? listed : [])
          setFailed(false)
        }
      })
      .catch(() => active && setFailed(true))
    return () => {
      active = false
    }
  }, [reloads])

  useEffect(() => {
    if (!partial || !typed) {
      return
    }
    let active = true
    const timer = setTimeout(() => {
      catalogApi
        .listCatalog(typed)
        .then((listed) => {
          if (active) {
            setFound({ query: typed, items: listed })
            setFailed(false)
          }
        })
        .catch(() => active && setFailed(true))
    }, 200)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [partial, typed, reloads])

  function search(next: string) {
    setQuery(next)
    list.current?.scrollTo?.({ top: 0 })
  }

  const matches = typed && catalog ? (found?.query === typed ? found.items : searchCatalog(catalog, typed)) : []
  const { recent, usual } = recentAndUsual(catalog ?? [])
  const addedCount = session.keys.length
  const named = matches.some(({ name }) => name === typed)

  function row(item: CatalogItem) {
    const added = session.byCatalog[item.id] ?? []
    const line = items.find(({ key }) => key === added.at(-1))
    return (
      <li key={item.id} className={line ? 'add-items__row add-items__row--added' : 'add-items__row'}>
        <button type="button" className="list__button" onClick={() => onAdd(item)}>
          <span className="group__main">
            <span className="group__title">{item.name}</span>
            <span className="muted">{[item.trade, item.unit, item.brandModel].filter(Boolean).join('，')}</span>
          </span>
          <CatalogPrice amount={item.unitPrice} />
        </button>
        {line && (
          <div className="add-items__added">
            <span className="badge badge--paid">已加入{added.length > 1 ? ` ×${added.length}` : ''}</span>
            <label className="add-items__quantity">
              <input className={lacksQuantity(line) ? 'input input--unfilled' : 'input'} placeholder="未填" aria-label={`${item.name}的數量`} inputMode="decimal" value={line.quantity} onChange={(event) => onQuantity(line.key, event.target.value)} />
              <span>{[line.unit, line.space].filter(Boolean).join('・')}</span>
            </label>
            <button type="button" className="button button--quiet button--small" aria-label={`復原：不加「${item.name}」`} onClick={() => onUndo(line)}>
              復原
            </button>
            {sourceOf(line) && <span className="hint add-items__area">{sourceOf(line) === '整案坪數' ? '先帶整案坪數，記得改成實際範圍' : sourceOf(line)}</span>}
          </div>
        )}
      </li>
    )
  }

  function rows(title: string, listed: CatalogItem[]) {
    return (
      listed.length > 0 && (
        <section aria-label={title}>
          <h3 className="add-items__title">{title}</h3>
          <ul className="group">{listed.map(row)}</ul>
        </section>
      )
    )
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉加項目" onClick={onClose} />
      <div ref={sheet} className="sheet add-items" role="dialog" aria-modal="true" aria-label="加項目" tabIndex={-1}>
        <div className="add-items__top">
          <div className="sheet__header">
            <input className="input" type="search" aria-label="搜尋項目庫" placeholder="搜尋工種、項目、品牌" value={query} onChange={(event) => search(event.target.value)} />
            <button type="button" className={addedCount > 0 ? 'button button--primary' : 'button button--secondary'} onClick={onClose}>
              {addedCount > 0 ? `完成（${addedCount}）` : '關閉'}
            </button>
          </div>
        </div>
        <div ref={list} className="add-items__body">
          {!typed && (
            <div className="add-items__sources" role="group" aria-label="其他來源">
              <button type="button" className="add-items__source" onClick={() => onBlank('')}>
                空白項目
              </button>
              {sources.map(({ label, note, onOpen }) => (
                <button key={label} type="button" className="add-items__source" onClick={onOpen}>
                  {label}
                  {note && <span className="muted">{note}</span>}
                </button>
              ))}
            </div>
          )}
          {(session.notice || starterNotice) && (
            <p className="notice" role="status">
              {session.notice || starterNotice}
            </p>
          )}
          {failed && <LoadRetryNotice text="項目庫沒載入。" onRetry={() => setReloads((count) => count + 1)} />}
          {catalog === null && !failed && <p className="muted">載入中…</p>}
          {catalog?.length === 0 && (
            <>
              <p className="empty">項目庫還是空的。加入常用項目範本後點選就好；送出報價後，用過的項目也會自動存進來。</p>
              <StarterCatalogButton
                prominent
                onAdded={(message) => {
                  setStarterNotice(message)
                  setReloads((count) => count + 1)
                }}
                onError={setStarterNotice}
              />
            </>
          )}
          {typed && matches.length > 0 && <ul className="group">{matches.map(row)}</ul>}
          {typed && catalog !== null && matches.length === 0 && <p className="empty">{`項目庫沒有「${typed}」`}</p>}
          {typed && !named && (
            <button type="button" className="button button--secondary button--block" onClick={() => onBlank(typed)}>
              新增「{typed}」
            </button>
          )}
          {!typed && rows('最近用過', recent)}
          {!typed && (recent.length > 0 ? rows('其他常用項目', usual) : usual.length > 0 && <ul className="group">{usual.map(row)}</ul>)}
        </div>
      </div>
    </>
  )
}

export default AddItemsSheet
