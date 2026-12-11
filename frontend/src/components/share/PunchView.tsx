import type { SharePunch } from '../../api/types.ts'
import PunchFixList from './PunchFixList.tsx'
import type { UpdateProps } from './updateProps.ts'

function PunchView({ token, punch, address, onUpdated }: UpdateProps & { punch: SharePunch; address: string }) {
  return (
    <section className="stack">
      <dl className="figure-list" aria-label="缺失資訊">
        {punch.trade && (
          <div>
            <dt>工程</dt>
            <dd>{punch.trade}</dd>
          </div>
        )}
        {punch.crewName && (
          <div>
            <dt>師傅</dt>
            <dd>{punch.crewName}</dd>
          </div>
        )}
      </dl>
      {address && (
        <a className="button button--secondary button--block" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer">
          用地圖導航到工地
        </a>
      )}
      <PunchFixList token={token} items={punch.items} crewName={punch.crewName} onUpdated={onUpdated} />
    </section>
  )
}

export default PunchView
