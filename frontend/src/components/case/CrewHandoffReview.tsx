import { api, photoUrl, thumbUrl } from '../../api/client.ts'
import type { CrewAssignment } from '../../api/types.ts'

type Props = { assignment: CrewAssignment; run: (action: () => Promise<unknown>) => Promise<boolean> }

function CrewHandoffReview({ assignment, run }: Props) {
  const handoff = assignment.handoff
  if (!handoff || !assignment.doneAt) {
    return null
  }
  const hidden = handoff.hiddenAt !== null
  return (
    <div className={`crew-handoff${hidden ? ' crew-handoff--hidden' : ''}`} role="group" aria-label="給下一個工種的話">
      <div className="row">
        <strong>給下一個工種的話</strong>
        {hidden && <span className="badge badge--warning">已隱藏，師傅看不到</span>}
      </div>
      {handoff.note && <p className="pre-wrap">{handoff.note}</p>}
      {handoff.photoIds.length > 0 && (
        <div className="photo-grid">
          {handoff.photoIds.map((id) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt={`${assignment.trade}交接照片`} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <button
        type="button"
        className="button button--quiet button--small"
        onClick={() => run(() => api.setCrewHandoffHidden(assignment.id, { hidden: !hidden }))}
      >
        {hidden ? '重新給下一個工種看' : '隱藏（資訊有誤）'}
      </button>
    </div>
  )
}

export default CrewHandoffReview
