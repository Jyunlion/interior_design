import type { SharePunch } from '../../api/types.ts'
import PunchFixList from './PunchFixList.tsx'
import SiteMapLink from './SiteMapLink.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/crew-link.css'

function PunchView({ token, punch, address, onUpdated }: UpdateProps & { punch: SharePunch; address: string }) {
  return (
    <section className="stack crew-share">
      <PunchFixList token={token} items={punch.items} crewName={punch.crewName} onUpdated={onUpdated} />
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
      <SiteMapLink address={address} />
    </section>
  )
}

export default PunchView
