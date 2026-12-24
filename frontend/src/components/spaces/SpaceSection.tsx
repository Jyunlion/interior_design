import { Children, type ReactNode, useId, useState } from 'react'
import MoreRows from '../MoreRows.tsx'

type Props = { title: string; aside?: ReactNode; unit?: string; children: ReactNode; foot?: ReactNode }

const shownRows = 6

function SpaceSection({ title, aside, unit = '項', children, foot }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const rows = Children.toArray(children)
  const hidden = rows.length > shownRows + 1 ? rows.length - shownRows : 0
  if (rows.length === 0) {
    return null
  }
  return (
    <section className="space-section" aria-labelledby={id}>
      <h2 id={id} className="section-title">
        {title}
        {aside && <span className="space-section__aside">{aside}</span>}
      </h2>
      <ul className="group">
        {open || hidden === 0 ? rows : rows.slice(0, shownRows)}
        <MoreRows hidden={hidden} open={open} unit={unit} onToggle={() => setOpen(!open)} />
      </ul>
      {foot}
    </section>
  )
}

export default SpaceSection
