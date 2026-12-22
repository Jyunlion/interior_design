import { useState } from 'react'
import { errorMessage, outletsApi } from '../../api/client.ts'
import type { ShareCrewOutlets } from '../../api/types.ts'
import { groupBySpace } from '../../lib/clientList.ts'
import { formatDate } from '../../lib/format.ts'
import { outletChanges, outletTotals } from '../../lib/outlets.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import OutletLineText from './OutletLineText.tsx'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'

const refreshed = '設計師剛剛又改了，已更新成最新的，請再看一次'

function OutletUpdate({ token, outlets, onUpdated }: UpdateProps & { outlets: ShareCrewOutlets }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reloadWhenChanged = useReloadWhenChanged()
  const changes = outletChanges(outlets.previous ?? [], outlets.lines)

  async function markSeen() {
    setBusy(true)
    try {
      const view = await outletsApi.crewSeen(token, outlets.seen)
      setError('')
      onUpdated(view)
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? refreshed : errorMessage(failure))
    }
    setBusy(false)
  }

  return (
    <section className="notice notice--warning stack outlet-update" aria-label="開關插座改了">
      <h3>開關插座改了，和上次看的不同</h3>
      {changes.length > 0 ? (
        <ul>
          {changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
      ) : (
        <p>順序或業主的補充有調整，請再看一次下面的表。</p>
      )}
      <ErrorText message={error} />
      <button type="button" className="button button--secondary" disabled={busy} onClick={() => void markSeen()}>
        知道改了哪裡
      </button>
    </section>
  )
}

function CrewOutlets({ token, outlets, onUpdated }: UpdateProps & { outlets?: ShareCrewOutlets }) {
  if (!outlets || (outlets.lines.length === 0 && !outlets.previous)) {
    return null
  }
  const { lines, confirmedAt, previous } = outlets
  return (
    <ShareFold id="crew-outlets-title" title="開關插座" meta={confirmedAt ? '業主已確認' : '業主還沒確認'} metaTone={confirmedAt ? undefined : 'danger'} defaultOpen={previous !== null}>
      {previous && <OutletUpdate token={token} outlets={outlets} onUpdated={onUpdated} />}
      {confirmedAt ? <p className="muted">業主 {formatDate(confirmedAt)} 確認</p> : <p className="text-danger">業主還沒確認，數量和高度可能會改，先不要開槽配線</p>}
      {lines.length === 0 && <p>目前沒有列出項目，請 LINE 問設計師。</p>}
      {lines.length > 0 && <p>高度從完成的地板往上量。合計：{outletTotals(lines)}</p>}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                <OutletLineText line={line} />
                {line.checking && <p className="text-danger">業主有補充，等設計師確認後再做這一項</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="hint">現場做不到或位置有衝突，先不要施作，請直接 LINE 設計師。</p>
    </ShareFold>
  )
}

export default CrewOutlets
