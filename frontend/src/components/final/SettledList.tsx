import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { FinalGroup, FinalKind, FinalRecord } from '../../api/types.ts'
import { finalKindNames, groupTitle, latestDay, recordScreen, recordText } from '../../lib/finalDesign.ts'
import type { ListEntry } from '../../lib/listEntry.ts'

type PlaceProps = { caseId: number; from: ListEntry }

function SettledRow({ caseId, from, kind, record, ticked }: PlaceProps & { kind: FinalKind; record: FinalRecord; ticked: boolean }) {
  const { title, version, note, day } = recordText(kind, record)
  return (
    <Link className={`settled-row${ticked ? '' : ' settled-row--inside'}`} to={recordScreen(caseId, kind, record, from)}>
      {ticked && <Tick />}
      <span className="settled-row__main">
        <span>
          <span className="settled-row__title">{title}</span> {version && <span className="settled-row__version">{version}</span>}
        </span>
        {note && <span className="settled-row__note">{note}</span>}
      </span>
      <span className="settled-row__day">{day}</span>
    </Link>
  )
}

function Tick() {
  return (
    <span className="settled-row__tick" aria-hidden="true">
      ✓
    </span>
  )
}

function SettledGroup({ group, ...place }: PlaceProps & { group: FinalGroup }) {
  const { kind, records } = group
  if (records.length === 1) {
    return <SettledRow {...place} kind={kind} record={records[0]} ticked />
  }
  return (
    <details className="final-settled">
      <summary className="settled-row">
        <Tick />
        <span className="settled-row__title">{groupTitle(group)}</span>
        <span className="settled-row__day">{latestDay(group)}</span>
      </summary>
      {records.map((record) => (
        <SettledRow key={record.id} {...place} kind={kind} record={record} ticked={false} />
      ))}
    </details>
  )
}

function SettledList({ groups, action, ...place }: PlaceProps & { groups: FinalGroup[]; action: ReactNode }) {
  return (
    <section className="stack" aria-labelledby="final-settled">
      <div className="final-settled__head">
        <h2 id="final-settled" className="section-title">
          已定案
        </h2>
        {action}
      </div>
      <ul className="group">
        {groups.map((group) => (
          <li key={group.kind} aria-label={finalKindNames[group.kind]}>
            <SettledGroup {...place} group={group} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export default SettledList
