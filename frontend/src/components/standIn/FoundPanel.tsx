import { Link } from 'react-router'
import { api } from '../../api/client.ts'
import { crewWeekApi } from '../../api/crewWeek.ts'
import type { StandIn, StandInBefore, StandInFound, StandInToldInput, VisitAsk } from '../../api/types.ts'
import { formatNearDateTime, todayInTaipei } from '../../lib/format.ts'
import { crewMessage, formatDay, formatDayRange, schedulePath } from '../../lib/schedule.ts'
import { shareUrl } from '../../lib/share.ts'
import { alreadyFoundMessage, canCome, takenOverMessage } from '../../lib/standIn.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useVisitClashes } from '../../lib/useVisitClashes.ts'
import CrewPayQuickEdit from '../CrewPayQuickEdit.tsx'
import LineShareLink from '../LineShareLink.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import ShareActions from '../ShareActions.tsx'
import ClashLines from '../schedule/ClashLines.tsx'
import OtherAnswers from './OtherAnswers.tsx'

type Props = {
  standIn: StandIn
  found: StandInFound
  busy: boolean
  onTold: (input: StandInToldInput) => void
  onUndo: () => void
  onSwitch: (ask: VisitAsk) => void
  onChanged: () => void
}

type TellRowProps = { name: string; toldAt: string | null; note: string; message: string; onShared: () => void }

function TellRow({ name, toldAt, note, message, onShared }: TellRowProps) {
  return (
    <li className="stand-in-tell">
      <div className="stand-in-tell__who">
        <strong>{name}</strong>
        <span className="muted">{toldAt ? `${formatNearDateTime(toldAt)} 說了` : note}</span>
      </div>
      <LineShareLink className="button button--secondary button--small" message={message} label={`傳 LINE 告訴${name}`} onShared={onShared}>
        {toldAt ? '再傳一次' : '傳 LINE'}
      </LineShareLink>
    </li>
  )
}

function keptText({ name, keeps }: StandInBefore): string {
  return keeps ? `${name}做到 ${formatDay(keeps.endsOn)}，他的出工和請款都留著。` : `${name}改成不用再進場，他回報過的都留著。`
}

function FoundPanel({ standIn, found, busy, onTold, onUndo, onSwitch, onChanged }: Props) {
  const { visit } = standIn
  const { before } = found
  const alsoCan = found.others.filter((ask) => canCome(ask) && !ask.toldAt)
  const others = found.others.filter((ask) => !alsoCan.includes(ask))
  const clashes = useVisitClashes([visit], todayInTaipei())
  const busyOf = (ask: VisitAsk) => standIn.candidates.find(({ contactId }) => contactId === ask.contactId)?.busy ?? []
  const link = useLoaded(`stand-in-link:${visit.id}:${found.ask.id}`, () => api.crewAssignmentLink(visit.id))
  const payMissing = visit.agreedPay === null && !visit.dayRate

  const otherAnswers = alsoCan.length > 0 && <OtherAnswers visit={visit} answers={alsoCan} busyOf={busyOf} busy={busy} onSwitch={onSwitch} onThanked={(ask) => onTold({ askIds: [ask.id], before: false })} />

  return (
    <>
      <section className="notice notice--done stand-in-found" role="status">
        <p>
          改請<strong>{visit.crewName}</strong>，{formatDayRange(visit.startsOn, visit.endsOn)}進場
        </p>
        {found.canUndo ? (
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={onUndo}>
            復原
          </button>
        ) : (
          <Link className="button button--quiet button--small" to={schedulePath(visit.caseId, visit.id)}>
            看排程 ›
          </Link>
        )}
      </section>
      <ClashLines clashes={clashes} caseId={visit.caseId} />
      {before.visitId && (
        <p className="muted stand-in-kept">
          {keptText(before)}
          <Link to={schedulePath(visit.caseId, before.visitId)}>看{before.name}那筆 ›</Link>
        </p>
      )}
      {found.notified && otherAnswers}
      {link.phase === 'failed' && <LoadRetryNotice text={`${visit.crewName}的進場連結沒載入。`} onRetry={link.reload} />}
      {link.value && (
        <ShareActions
          token={link.value.token}
          title={found.notified ? `進場通知已經傳給${visit.crewName}` : `把進場通知傳給${visit.crewName}`}
          previewLabel="預覽師傅畫面"
          lineLabel={found.notified ? '再傳一次' : '傳到 LINE'}
          lineTone={found.notified ? 'secondary' : 'primary'}
          message={crewMessage(visit, shareUrl(link.value.token), link.value.work.items, false, link.value.selections, link.value)}
          onShared={() => void crewWeekApi.told([visit]).then(onChanged, onChanged)}
        />
      )}
      {!found.notified && otherAnswers}
      {payMissing && (
        <div className="stand-in-pay">
          <CrewPayQuickEdit crew={visit} who={visit.crewName} sendsElsewhere onSaved={onChanged} />
        </div>
      )}
      {(before.told || others.length > 0) && (
        <section className="stack" aria-label="也要說一聲">
          <h2 className="section-title">也要說一聲</h2>
          <ul className="group">
            {before.told && <TellRow name={before.name} toldAt={before.toldAt} note={before.keeps ? `做到 ${formatDay(before.keeps.endsOn)}，後面換人` : '這次不用過來'} message={takenOverMessage(before.name, visit, before)} onShared={() => onTold({ askIds: [], before: true })} />}
            {others.map((ask) => (
              <TellRow key={ask.id} name={ask.crewName} toldAt={ask.toldAt} note="問過，已經找到人了" message={alreadyFoundMessage(ask.crewName, visit, ask)} onShared={() => onTold({ askIds: [ask.id], before: false })} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

export default FoundPanel
