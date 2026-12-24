import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { Quote, QuoteSource } from '../api/types.ts'
import { normalizedName } from '../lib/catalogSuggestions.ts'
import { formatNearDate } from '../lib/format.ts'
import { groupItems } from '../lib/itemGroups.ts'
import { draftAmount, duplicateItem, toDraftItems, type DraftItem } from '../lib/items.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import '../styles/add-items.css'

type Props = {
  caseId: number
  known: QuoteSource[] | null
  items: DraftItem[]
  onAdd: (items: DraftItem[], caseName: string) => void
  onClose: () => void
}

type Opened = { source: QuoteSource; quote: Quote; lines: DraftItem[] }

function sameItem(a: DraftItem, b: DraftItem): boolean {
  return a.trade.trim() === b.trade.trim() && normalizedName(a.name) === normalizedName(b.name)
}

function PastQuoteSheet({ caseId, known, items, onAdd, onClose }: Props) {
  const [sources, setSources] = useState<QuoteSource[] | null>(known)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState('')
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })

  useEffect(() => {
    if (known) {
      return
    }
    api
      .listQuoteSources(caseId)
      .then(setSources)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId, known])

  async function open(source: QuoteSource) {
    setBusy(true)
    try {
      const quote = await api.getQuote(source.quoteId)
      setOpened({ source, quote, lines: toDraftItems(quote.items) })
      setPicked([])
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function toggle(keys: string[], on: boolean) {
    setPicked((current) => (on ? [...new Set([...current, ...keys])] : current.filter((key) => !keys.includes(key))))
  }

  function add() {
    if (opened) {
      onAdd(opened.lines.filter(({ key }) => picked.includes(key)).map(duplicateItem), opened.source.caseName)
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉過去的案件" onClick={onClose} />
      <div ref={sheet} className="sheet measured-sheet" role="dialog" aria-modal="true" aria-label="從過去的案件加入" tabIndex={-1}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{opened ? opened.source.caseName : '從過去的案件加入'}</h2>
          <button type="button" className="button button--secondary" onClick={opened ? () => setOpened(null) : onClose}>
            {opened ? '換一個案件' : '關閉'}
          </button>
        </div>
        <ErrorText message={error} />
        {!opened && !sources && !error && <p className="muted">載入中…</p>}
        {!opened && sources && (
          <ul className="group">
            {sources.map((source) => (
              <li key={source.quoteId}>
                <button type="button" className="list__button" disabled={busy} onClick={() => void open(source)}>
                  <span className="group__main">
                    <span className="group__title">{source.caseName}</span>
                    <span className="muted">
                      {formatNearDate(source.createdAt)}・{source.itemCount} 項{source.areaPing > 0 ? `・${source.areaPing} 坪` : ''}
                    </span>
                  </span>
                  <Money amount={source.total} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {opened && (
          <>
            <p className="hint">數量和單價是 {formatNearDate(opened.quote.createdAt)} 那份報價的，加入後記得改。</p>
            {groupItems(opened.lines).map((group) => {
              const keys = group.items.map(({ key }) => key)
              const all = keys.every((key) => picked.includes(key))
              return (
                <section key={group.section} className="measured-sheet__group" aria-label={group.section}>
                  <div className="add-items__group-head">
                    <h3 className="measured-sheet__heading">{group.section}</h3>
                    <button type="button" className="button button--quiet button--small" aria-label={`${all ? '全不選' : '全選'}${group.section}`} onClick={() => toggle(keys, !all)}>
                      {all ? '全不選' : '全選'}
                    </button>
                  </div>
                  <ul className="group">
                    {group.items.map((line) => (
                      <li key={line.key} className="group__item">
                        <label className="checkbox add-items__past">
                          <input type="checkbox" checked={picked.includes(line.key)} onChange={(event) => toggle([line.key], event.target.checked)} />
                          <span className="group__main">
                            <span className="group__title">
                              {line.name}{' '}
                              {items.some((item) => sameItem(item, line)) && <span className="badge">報價已有</span>}
                            </span>
                            <span className="muted">
                              {line.quantity} {line.unit}
                            </span>
                          </span>
                          <Money amount={draftAmount(line)} />
                        </label>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
            <div className="measured-sheet__footer">
              <button type="button" className="button button--primary button--block" disabled={picked.length === 0} onClick={add}>
                {picked.length > 0 ? `加入 ${picked.length} 項` : '先勾選要加入的項目'}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}

export default PastQuoteSheet
