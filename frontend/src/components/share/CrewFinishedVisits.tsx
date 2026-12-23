import type { CrewFinishedVisit, CrewNeed, CrewUnreportedVisit } from '../../api/types.ts'
import { crewNeedsText, groupFinished } from '../../lib/crewNeeds.ts'
import { formatDate } from '../../lib/format.ts'
import DayRangeText from './DayRangeText.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/crew-finished-visits.css'

type Props = { visits: CrewFinishedVisit[] }

export function VisitNews({ needs }: { needs: CrewNeed[] }) {
  const text = crewNeedsText(needs)
  return text && <p className="crew-visit-needs">{text}，請打開進場連結看</p>
}

function visitPath({ crewToken }: Pick<CrewFinishedVisit, 'crewToken'>): string {
  return `/s/${encodeURIComponent(crewToken)}`
}

export function VisitsToFinish({ visits }: Props) {
  const { toFinish } = groupFinished(visits)
  if (toFinish.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-labelledby="crew-to-finish-title">
      <h2 id="crew-to-finish-title" className="section-title">
        做完了，還有事要處理
      </h2>
      <ul className="stack crew-schedule">
        {toFinish.map((visit) => (
          <li key={visit.id} className="crew-hero" aria-label={`${visit.caseName} ${visit.trade}`}>
            <p className="crew-hero__trade">
              {visit.trade}・{visit.caseName}
            </p>
            <p className="crew-visit-needs">{crewNeedsText(visit.needs ?? [])}</p>
            <a className="button button--primary button--block button--large" href={visitPath(visit)}>
              打開進場連結
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function UnreportedVisits({ visits }: { visits: CrewUnreportedVisit[] }) {
  if (visits.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-labelledby="crew-unreported-title">
      <h2 id="crew-unreported-title" className="section-title">
        日期過了，做完了嗎？
      </h2>
      <ul className="stack crew-schedule">
        {visits.map((visit) => (
          <li key={visit.id} className="crew-hero" aria-label={`${visit.caseName} ${visit.trade}`}>
            <p className="crew-hero__trade">
              {visit.trade}・{visit.caseName}
              {visit.rescheduling && <span className="badge badge--warning">改期申請中</span>}
            </p>
            <p className="crew-hero__dates">
              <DayRangeText startsOn={visit.startsOn} endsOn={visit.endsOn} />
            </p>
            {visit.rescheduling && <p className="hint">等設計師回覆新的日期；已經做完的話，可以直接回報完工。</p>}
            <a className={`button button--block ${visit.rescheduling ? 'button--secondary' : 'button--primary button--large'}`} href={visitPath(visit)}>
              {visit.rescheduling ? '打開進場連結' : '回報完工，或說還要幾天'}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function FoldedVisits({ id, title, visits }: Props & { id: string; title: string }) {
  if (visits.length === 0) {
    return null
  }
  return (
    <ShareFold id={id} title={title} meta={`${visits.length} 筆`}>
      <ul className="group">
        {visits.map((visit) => (
          <li key={visit.id}>
            <a className="group__link crew-finished-visit" href={visitPath(visit)}>
              <span>
                {visit.trade}・{visit.caseName}
              </span>
              <span className="muted">{formatDate(visit.doneOn)} 完工</span>
            </a>
          </li>
        ))}
      </ul>
    </ShareFold>
  )
}

export function VisitsWithNothingUrgent({ visits }: Props) {
  const { toClaim, settled } = groupFinished(visits)
  return (
    <>
      <FoldedVisits id="crew-to-claim-title" title="還可以請款" visits={toClaim} />
      <FoldedVisits id="crew-settled-title" title="最近完工" visits={settled} />
    </>
  )
}
