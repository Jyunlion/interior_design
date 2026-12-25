import { Link } from 'react-router'
import { api } from '../../api/client.ts'
import { crewWeekApi } from '../../api/crewWeek.ts'
import type { StandIn, StandInFound, StandInToldInput } from '../../api/types.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { crewMessage, formatDayRange, schedulePath } from '../../lib/schedule.ts'
import { shareUrl } from '../../lib/share.ts'
import { alreadyFoundMessage, notThisTimeMessage } from '../../lib/standIn.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import CrewPayQuickEdit from '../CrewPayQuickEdit.tsx'
import LineShareLink from '../LineShareLink.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import ShareActions from '../ShareActions.tsx'

type Props = {
  standIn: StandIn
  found: StandInFound
  busy: boolean
  onTold: (input: StandInToldInput) => void
  onUndo: () => void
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

function FoundPanel({ standIn, found, busy, onTold, onUndo, onChanged }: Props) {
  const { visit } = standIn
  const { before, others } = found
  const link = useLoaded(`stand-in-link:${visit.id}:${found.ask.id}`, () => api.crewAssignmentLink(visit.id))
  const payMissing = visit.agreedPay === null && !visit.dayRate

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
      {payMissing && (
        <div className="stand-in-pay">
          <CrewPayQuickEdit crew={visit} who={visit.crewName} sendsElsewhere onSaved={onChanged} />
        </div>
      )}
      {(before.told || others.length > 0) && (
        <section className="stack" aria-label="也要說一聲">
          <h2 className="section-title">也要說一聲</h2>
          <ul className="group">
            {before.told && <TellRow name={before.name} toldAt={before.toldAt} note="這次不用過來" message={notThisTimeMessage(before.name, visit, before)} onShared={() => onTold({ askIds: [], before: true })} />}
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
