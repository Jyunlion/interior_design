import type { ReactNode } from 'react'
import { useKeptOpen } from '../lib/keptOpen.ts'
import '../styles/unused-fold.css'

type Props = { name: string; titles: string[]; children: ReactNode }

function UnusedFold({ name, titles, children }: Props) {
  const [open, setOpen] = useKeptOpen(name)
  return (
    <details className="unused-fold" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="unused-fold__summary">
        <span className="unused-fold__title">還沒用到的 {titles.length} 項</span>
        <span className="unused-fold__names">{titles.join('、')}</span>
      </summary>
      {children}
    </details>
  )
}

export default UnusedFold
