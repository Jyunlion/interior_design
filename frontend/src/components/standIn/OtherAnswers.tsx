import type { CrewBookVisit, StandIn, VisitAsk } from '../../api/types.ts'
import { alreadyFoundMessage, askStatus, replyText } from '../../lib/standIn.ts'
import LineShareLink from '../LineShareLink.tsx'
import ChooseCrew from './ChooseCrew.tsx'

type Props = { visit: StandIn['visit']; answers: VisitAsk[]; busyOf: (ask: VisitAsk) => CrewBookVisit[]; busy: boolean; onSwitch: (ask: VisitAsk) => void; onThanked: (ask: VisitAsk) => void }

function OtherAnswers({ visit, answers, busyOf, busy, onSwitch, onThanked }: Props) {
  const title = answers.length === 1 ? `${answers[0].crewName}也說可以` : `還有 ${answers.length} 位說可以`
  return (
    <section className="stack" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      <ul className="group">
        {answers.map((ask) => (
          <li key={ask.id} className="stand-in">
            <h3 className="stand-in__name">{ask.crewName}</h3>
            <p className="stand-in__reply">
              <strong>{replyText(ask)}</strong> <span className="muted">{askStatus(ask)}</span>
            </p>
            {ask.note && <p className="pre-wrap">「{ask.note}」</p>}
            <ChooseCrew name={ask.crewName} busyAt={busyOf(ask)} caseId={visit.caseId} label={`改請${ask.crewName}`} text="改請這位" tone="secondary" busy={busy} onChoose={() => onSwitch(ask)}>
              <LineShareLink className="button button--secondary button--small" message={alreadyFoundMessage(ask.crewName, visit, ask)} label={`傳 LINE 謝謝${ask.crewName}`} onShared={() => onThanked(ask)}>
                謝謝，這次不用
              </LineShareLink>
            </ChooseCrew>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default OtherAnswers
