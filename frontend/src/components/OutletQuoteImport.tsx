import { useState } from 'react'
import { useSearchParams } from 'react-router'
import type { DraftItem } from '../lib/items.ts'
import { countText, hasOutletLines, missingOutlets, type OutletCount } from '../lib/outletQuote.ts'
import { outletSheetParam } from '../lib/quoteLinks.ts'
import OutletItemsSheet from './OutletItemsSheet.tsx'

type Props = { counts: OutletCount[] | null; items: DraftItem[]; onChange: (items: DraftItem[]) => void }

function OutletQuoteImport({ counts, items, onChange }: Props) {
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(params.has(outletSheetParam))
  const [notice, setNotice] = useState('')

  if (!counts || counts.length === 0) {
    return null
  }
  const missing = hasOutletLines(items) ? missingOutlets(items, counts) : []

  function close() {
    setOpen(false)
    if (params.has(outletSheetParam)) {
      const rest = new URLSearchParams(params)
      rest.delete(outletSheetParam)
      setParams(rest, { replace: true })
    }
  }

  return (
    <>
      <button type="button" className="button button--secondary button--block" onClick={() => setOpen(true)}>
        從開關插座表加入
      </button>
      {missing.length > 0 && <p className="hint">表上還有沒加進報價的：{missing.map(countText).join('、')}</p>}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {open && (
        <OutletItemsSheet
          counts={counts}
          items={items}
          onApply={(next, summary) => {
            onChange(next)
            setNotice(`已從開關插座表${summary}。`)
            close()
          }}
          onClose={close}
        />
      )}
    </>
  )
}

export default OutletQuoteImport
