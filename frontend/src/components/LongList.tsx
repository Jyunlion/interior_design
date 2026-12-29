import { useState, type ReactNode } from 'react'
import { foldRows } from '../lib/foldRows.ts'
import { usePrinting } from '../lib/usePrinting.ts'

const rowsShown = 10

function LongList<T>({ items, children }: { items: T[]; children: (shown: T[]) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const everything = usePrinting() || open
  const { first, hidden } = foldRows(items, rowsShown)
  return (
    <>
      {children(everything ? items : first)}
      {hidden > 0 && !everything && (
        <button type="button" className="button button--secondary no-print" onClick={() => setOpen(true)}>
          顯示全部 {items.length} 筆
        </button>
      )}
    </>
  )
}

export default LongList
