import { useState, type ComponentProps } from 'react'
import { Link } from 'react-router'
import { groupWords, shownLines, type VisitGroup, type VisitSection } from '../../lib/siteVisit.ts'
import MoreRows from '../MoreRows.tsx'
import VisitLineRow from './VisitLineRow.tsx'

type Actions = Pick<ComponentProps<typeof VisitLineRow>, 'onTick' | 'onPhoto'>

function Section({ section, onlyOpen, ...actions }: { section: VisitSection; onlyOpen: boolean } & Actions) {
  const [all, setAll] = useState(false)
  const first = shownLines(section)
  if (section.offer) {
    const { key, names } = section.offer
    return onlyOpen ? null : (
      <div className="visit-section visit-offer">
        <h3>{section.head}</h3>
        <p>{names.join('、')}</p>
        <button type="button" className="button button--secondary" onClick={() => actions.onTick(key, true)}>
          用這份清單
        </button>
      </div>
    )
  }
  const lines = onlyOpen ? first.filter(({ done }) => !done) : all ? section.lines : first
  if (lines.length === 0) {
    return null
  }
  return (
    <div className={`visit-section${section.urgent ? ' visit-section--urgent' : ''}`}>
      {section.head && <h3>{section.head}</h3>}
      <ul>
        {lines.map((line) => (
          <VisitLineRow key={line.key} line={line} urgent={section.urgent} {...actions} />
        ))}
        {!onlyOpen && <MoreRows hidden={section.lines.length - first.length} open={all} onToggle={() => setAll(!all)} unit="項" />}
      </ul>
      {section.more && (
        <Link className="visit-section__more" to={section.more.to}>
          {section.more.label} ›
        </Link>
      )}
    </div>
  )
}

function VisitGroupList({ group, onlyOpen, ...actions }: { group: VisitGroup; onlyOpen: boolean } & Actions) {
  const { mark, name } = groupWords[group.kind]
  const lines = group.sections.flatMap(shownLines)
  const left = lines.filter(({ done }) => !done).length
  const finished = left === 0 && lines.length > 0
  if (onlyOpen && left === 0) {
    return null
  }
  return (
    <section className="visit-group" aria-label={name}>
      <h2 className={`visit-group__mark${finished ? ' visit-group__mark--done' : ''}`}>
        <span aria-hidden="true">{mark}</span>
        <span className="visually-hidden">{name}</span>
        {lines.length > 0 && <small>{finished ? '✓' : `剩 ${left}`}</small>}
      </h2>
      <div className="visit-group__sections">
        {group.sections.map((section) => (
          <Section key={section.key} section={section} onlyOpen={onlyOpen} {...actions} />
        ))}
      </div>
    </section>
  )
}

export default VisitGroupList
