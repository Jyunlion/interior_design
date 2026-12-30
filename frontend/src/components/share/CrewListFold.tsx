import type { ReactNode } from 'react'
import { groupBySpace, listDetail } from '../../lib/clientList.ts'
import { standingClass, type Standing } from '../../lib/crewStanding.ts'
import CrewIcon, { type CrewShape } from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/needs.css'

type Props<L> = {
  id: string
  title: string
  shape: CrewShape
  standing: Standing
  changed: boolean
  intro?: ReactNode
  lines: L[]
  show: (line: L) => ReactNode
  waitsFor: (line: L) => string
  hint: string
}

const linesShownAtOnce = 10

function RoomLines({ space, folded, count, waiting, children }: { space: string; folded: boolean; count: number; waiting: number; children: ReactNode }) {
  if (!folded) {
    return (
      <section className="need-group" aria-label={space}>
        <h3>{space}</h3>
        {children}
      </section>
    )
  }
  return (
    <details className="crew-room">
      <summary>
        <h3>{space}</h3>
        <span>
          {count} 項{waiting > 0 && <strong className="text-danger">・{waiting} 項待定</strong>}
        </span>
      </summary>
      {children}
    </details>
  )
}

function CrewListFold<L extends { id: number; space: string }>({ id, title, shape, standing: { meta, tone, text }, changed, intro, lines, show, waitsFor, hint }: Props<L>) {
  const groups = groupBySpace(lines)
  const folded = lines.length > linesShownAtOnce && groups.length > 1
  return (
    <ShareFold icon={<CrewIcon shape={shape} />} id={id} title={title} meta={meta} metaTone={tone} detail={listDetail(lines)} changed={changed}>
      <p className={standingClass(tone)}>{text}</p>
      {intro && <p>{intro}</p>}
      {groups.map((group) => (
        <RoomLines key={group.space} space={group.space} folded={folded} count={group.lines.length} waiting={group.lines.filter((line) => waitsFor(line)).length}>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                {show(line)}
                {waitsFor(line) && <p className="text-danger">{waitsFor(line)}</p>}
              </li>
            ))}
          </ul>
        </RoomLines>
      ))}
      <p className="hint">{hint}</p>
    </ShareFold>
  )
}

export default CrewListFold
