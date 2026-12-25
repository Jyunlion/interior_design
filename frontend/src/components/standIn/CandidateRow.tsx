import type { StandIn, StandInCandidate } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { askStatus, busyText, lastPayText, replyText, visitQuestion } from '../../lib/standIn.ts'
import CrewGlance from '../crews/CrewGlance.tsx'
import LineShareLink from '../LineShareLink.tsx'

type Props = {
  candidate: StandInCandidate
  standIn: Pick<StandIn, 'visit' | 'district'>
  next?: boolean
  busy: boolean
  onAsked: (candidate: StandInCandidate) => void
  onPrepare: (candidate: StandInCandidate) => void
  onChoose: (candidate: StandInCandidate) => void
}

function CandidateRow({ candidate, standIn, next = false, busy, onAsked, onPrepare, onChoose }: Props) {
  const { name, phone, trades, sameTrade, ask, track, lastCase, lastPay } = candidate
  const asked = Boolean(ask?.sentAt)
  const canCome = ask?.answer === 'yes' || ask?.answer === 'other_dates'
  const reply = ask ? replyText(ask) : ''
  const status = askStatus(ask)
  return (
    <li className="stand-in">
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
      <div className="stand-in__actions">
        {phone && (
          <a className="button button--secondary button--small" href={telHref(phone)} aria-label={`打電話給${name}`}>
            撥打
          </a>
        )}
        {!canCome &&
          (ask ? (
            <LineShareLink className={`button button--small ${next ? 'button--line' : 'button--secondary'}`} message={visitQuestion(name, standIn.visit, standIn.district, ask.shareToken)} label={`傳 LINE 問${name}`} onShared={() => onAsked(candidate)}>
              {asked ? '再問一次' : '傳 LINE 問'}
            </LineShareLink>
          ) : (
            <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`要問${name}`} onClick={() => onPrepare(candidate)}>
              也問這位
            </button>
          ))}
        {ask && (asked || canCome) && ask.answer !== 'no' && (
          <button type="button" className={`button button--small ${canCome && next ? 'button--primary' : 'button--secondary'}`} disabled={busy} aria-label={`就請${name}`} onClick={() => onChoose(candidate)}>
            就請這位
          </button>
        )}
      </div>
    </li>
  )
}

export default CandidateRow
