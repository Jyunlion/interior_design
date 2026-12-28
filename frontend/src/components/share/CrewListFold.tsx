import type { ReactNode } from 'react'
import { groupBySpace } from '../../lib/clientList.ts'
import type { Standing } from '../../lib/crewStanding.ts'
import ShareFold from './ShareFold.tsx'
import '../../styles/needs.css'

type Props<L> = {
  id: string
  title: string
  standing: Standing
  open: boolean
  intro?: ReactNode
  lines: L[]
  show: (line: L) => ReactNode
  waitsFor: (line: L) => string
  hint: string
}

function CrewListFold<L extends { id: number; space: string }>({ id, title, standing: { meta, tone, text }, open, intro, lines, show, waitsFor, hint }: Props<L>) {
  return (
    <ShareFold id={id} title={title} meta={meta} metaTone={tone} open={open}>
      <p className={tone ? 'text-danger' : 'muted'}>{text}</p>
      {intro && <p>{intro}</p>}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                {show(line)}
                {waitsFor(line) && <p className="text-danger">{waitsFor(line)}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="hint">{hint}</p>
    </ShareFold>
  )
}

export default CrewListFold
