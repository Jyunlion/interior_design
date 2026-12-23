import { useState } from 'react'
import { useSearchParams } from 'react-router'
import type { DraftItem } from '../lib/items.ts'
import { hasLinesFrom, type ListedForQuote, missingFrom, type QuoteList } from '../lib/listQuote.ts'
import ListItemsSheet from './ListItemsSheet.tsx'

type Props = { list: QuoteList; listed: ListedForQuote | null; items: DraftItem[]; onChange: (items: DraftItem[]) => void }

function ListQuoteImport({ list, listed, items, onChange }: Props) {
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(params.has(list.sheetParam))
  const [notice, setNotice] = useState('')

  if (!listed || listed.counts.length === 0) {
    return null
  }
  const missing = hasLinesFrom(list, items) ? missingFrom(list, items, listed.counts) : []

  function close() {
    setOpen(false)
    if (params.has(list.sheetParam)) {
      const rest = new URLSearchParams(params)
      rest.delete(list.sheetParam)
      setParams(rest, { replace: true })
    }
  }

  return (
    <>
      <button type="button" className="button button--secondary button--block" onClick={() => setOpen(true)}>
        從{list.name}加入
      </button>
      {missing.length > 0 && <p className="hint">表上還有沒加進報價的：{missing.map(list.countText).join('、')}</p>}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {open && (
        <ListItemsSheet
          list={list}
          listed={listed}
          items={items}
          onApply={(next, summary) => {
            onChange(next)
            setNotice(`已從${list.name}${summary}。`)
            close()
          }}
          onClose={close}
        />
      )}
    </>
  )
}

export default ListQuoteImport
