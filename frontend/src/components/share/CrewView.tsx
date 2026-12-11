import { api } from '../../api/client.ts'
import type { ShareCrew } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { formatDayRange } from '../../lib/schedule.ts'
import ConfirmForm from './ConfirmForm.tsx'
import CrewDone from './CrewDone.tsx'
import CrewNeighbors from './CrewNeighbors.tsx'
import CrewWork from './CrewWork.tsx'
import CrewReschedule, { RescheduleNotice } from './CrewReschedule.tsx'
import DocumentList from './DocumentList.tsx'
import PunchFixList from './PunchFixList.tsx'
import type { UpdateProps } from './updateProps.ts'

function CrewView({ token, crew, address, onUpdated }: UpdateProps & { crew: ShareCrew; address: string }) {
  return (
    <section className="stack">
      <dl className="figure-list" aria-label="進場資訊">
        <div>
          <dt>工程</dt>
          <dd>{crew.trade}</dd>
        </div>
        <div>
          <dt>進場日期</dt>
          <dd>{formatDayRange(crew.startsOn, crew.endsOn)}</dd>
        </div>
        {crew.crewName && (
          <div>
            <dt>師傅</dt>
            <dd>{crew.crewName}</dd>
          </div>
        )}
      </dl>
      {address && (
        <a className="button button--secondary button--block" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer">
          用地圖導航到工地
        </a>
      )}
      <CrewNeighbors crew={crew} />
      {crew.siteRules && (
        <section className="notice notice--warning site-rules" aria-label="工地須知">
          <h2>工地須知</h2>
          <p className="pre-wrap">{crew.siteRules}</p>
        </section>
      )}
      {crew.note && (
        <div className="card">
          <h2>注意事項</h2>
          <p className="pre-wrap">{crew.note}</p>
        </div>
      )}
      {crew.punchItems && crew.punchItems.length > 0 && (
        <PunchFixList token={token} items={crew.punchItems} crewName={crew.doneBy || crew.confirmedBy || crew.crewName} onUpdated={onUpdated} />
      )}
      <CrewWork trade={crew.trade} work={crew.work} />
      {crew.drawings.length > 0 ? (
        <DocumentList token={token} documents={crew.drawings} heading="施工圖（最新版）" />
      ) : (
        <p className="muted">設計師還沒放上施工圖，需要的話請直接 LINE 詢問。</p>
      )}
      <RescheduleNotice crew={crew} />
      {crew.confirmedAt && !crew.doneAt && (
        <p className="notice">
          {crew.confirmedBy} 已於 {formatDateTime(crew.confirmedAt)} 確認可以進場
        </p>
      )}
      {!crew.confirmedAt && !crew.doneAt && (
        <ConfirmForm
          label="確認可以進場"
          initialName={crew.reschedule?.by || crew.crewName}
          hint={crew.reschedule ? '設計師回覆前，如果原本的日期也可以，直接確認即可。' : '日期排不過來請按下方「無法如期進場」；設計師改了日期會再傳一次。'}
          onConfirm={(name) => api.confirmShare(token, name)}
          onUpdated={onUpdated}
        />
      )}
      <CrewReschedule token={token} crew={crew} onUpdated={onUpdated} />
      <CrewDone token={token} crew={crew} onUpdated={onUpdated} />
    </section>
  )
}

export default CrewView
