import type { StandIn, StandInCandidate, StandInPhoneInput } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { askStatus, busyText, canCome, candidateAnchor, lastPayText, replyText, visitQuestion } from '../../lib/standIn.ts'
import CrewGlance from '../crews/CrewGlance.tsx'
import LineShareLink from '../LineShareLink.tsx'
import ChooseCrew from './ChooseCrew.tsx'

export type RowActions = {
  onCalled: (candidate: StandInCandidate) => void
  onAsked: (candidate: StandInCandidate) => void
  onPrepare: (candidate: StandInCandidate) => void
  onPhoneAnswer: (candidate: StandInCandidate, answer: StandInPhoneInput['answer']) => void
  onChoose: (candidate: StandInCandidate) => void
}

type Props = RowActions & {
  candidate: StandInCandidate
  standIn: Pick<StandIn, 'visit' | 'district'>
  next?: boolean
  called?: boolean
  busy: boolean
}

const phoneAnswers = [
  { answer: 'yes', text: '可以' },
  { answer: 'no', text: '不行' },
] as const

function CandidateRow({ candidate, standIn, next = false, called = false, busy, onCalled, onAsked, onPrepare, onPhoneAnswer, onChoose }: Props) {
  const { contactId, name, phone, trades, sameTrade, ask, track, lastCase, lastPay } = candidate
  const comes = canCome(ask)
  const reply = ask ? replyText(ask) : ''
  const status = askStatus(ask)
  const asksByLine = !comes && !called
  return (
    <li className="stand-in" id={candidateAnchor(contactId)}>
      <div className="stand-in__head">
        <h3 className="stand-in__name">{name}</h3>
        <span className={candidate.busy.length > 0 ? 'stand-in__days text-danger' : 'stand-in__days'}>{busyText(candidate.busy)}</span>
      </div>
      {reply && (
        <p className="stand-in__reply">
          <strong>{reply}</strong> <span className="muted">{status}</span>
        </p>
      )}
      {ask?.note && <p className="pre-wrap">「{ask.note}」</p>}
      {!reply && status && <p className="stand-in__asked">{status}</p>}
      <div className="stand-in__facts">
        {!sameTrade && trades.length > 0 && <span>{trades.join('、')}</span>}
        <CrewGlance track={track} />
        {lastCase && <span>上次在{lastCase}</span>}
        {lastPay && <span>{lastPayText(lastPay)}</span>}
      </div>
      {(called || ask?.byPhone) && (
        <div className="stand-in__call" role="group" aria-label={`${name}電話裡怎麼說`}>
          <span>電話裡怎麼說？</span>
          {phoneAnswers.map(({ answer, text }) => {
            const said = Boolean(ask?.byPhone) && ask?.answer === answer
            return (
              <button key={answer} type="button" className={`button button--small ${said ? 'stand-in__said' : 'button--secondary'}`} aria-pressed={said} disabled={busy} onClick={() => onPhoneAnswer(candidate, said ? '' : answer)}>
                {said && '✓ '}
                {text}
              </button>
            )
          })}
        </div>
      )}
      <ChooseCrew name={name} busyAt={candidate.busy} caseId={standIn.visit.caseId} label={`就請${name}`} text="就請這位" tone={(comes && next) || (called && ask?.answer !== 'no') ? 'primary' : 'secondary'} busy={busy} onChoose={() => onChoose(candidate)}>
        {phone && (
          <a className="button button--secondary button--small" href={telHref(phone)} aria-label={`打電話給${name}`} onClick={() => onCalled(candidate)}>
            撥打
          </a>
        )}
        {!comes &&
          (ask?.shareToken ? (
            <LineShareLink className={`button button--small ${next && asksByLine ? 'button--line' : 'button--secondary'}`} message={visitQuestion(name, standIn.visit, standIn.district, ask.shareToken)} label={`傳 LINE 問${name}`} onShared={() => onAsked(candidate)}>
              {ask.sentAt ? '再問一次' : '傳 LINE 問'}
            </LineShareLink>
          ) : (
            <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`要問${name}`} onClick={() => onPrepare(candidate)}>
              用 LINE 問
            </button>
          ))}
      </ChooseCrew>
    </li>
  )
}

export default CandidateRow
