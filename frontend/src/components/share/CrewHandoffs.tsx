import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { CrewOwnHandoff, ShareCrewHandoff, ShareView } from '../../api/types.ts'
import { handoffTitle } from '../../lib/crewHandoff.ts'
import OwnPhotoGrid from './OwnPhotoGrid.tsx'

function HandoffPhotos({ token, photoIds }: { token: string; photoIds: number[] }) {
  if (photoIds.length === 0) {
    return null
  }
  return (
    <div className="photo-grid photo-grid--whole">
      {photoIds.map((id) => (
        <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
          <img src={thumbUrl(sharePhotoUrl(token, id))} alt="交接照片" loading="lazy" />
        </a>
      ))}
    </div>
  )
}

type OwnHandoffProps = { token: string; handoff: CrewOwnHandoff; removableIds: number[]; onUpdated: (view: ShareView) => void }

export function OwnHandoff({ token, handoff, removableIds, onUpdated }: OwnHandoffProps) {
  return (
    <div className="crew-handoff crew-handoff--own">
      <h3>給下一個工種的話</h3>
      {handoff.note && <p className="pre-wrap">{handoff.note}</p>}
      <OwnPhotoGrid token={token} photoIds={handoff.photoIds} removableIds={removableIds} name="交接照片" onUpdated={onUpdated} />
    </div>
  )
}

function CrewHandoffs({ token, handoffs }: { token: string; handoffs: ShareCrewHandoff[] }) {
  if (handoffs.length === 0) {
    return null
  }
  return (
    <>
      {handoffs.map((handoff, index) => {
        const title = handoffTitle(handoff)
        return (
          <section key={`${index}-${handoff.trade}`} className="notice notice--warning crew-handoff crew-handoff--previous" aria-label={title}>
            <h2>{title}</h2>
            {handoff.note && <p className="pre-wrap">{handoff.note}</p>}
            <HandoffPhotos token={token} photoIds={handoff.photoIds} />
          </section>
        )
      })}
    </>
  )
}

export default CrewHandoffs
