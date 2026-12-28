import { useState } from 'react'
import type { ShareView } from '../../api/types.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import { crewShareApi } from '../../api/crewShare.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = { token: string; photoIds: number[]; removableIds: number[]; name: string; onUpdated: (view: ShareView) => void }

function OwnPhotoGrid({ token, photoIds, removableIds, name, onUpdated }: Props) {
  const [deleting, setDeleting] = useState<number | null>(null)
  if (photoIds.length === 0) {
    return null
  }
  const label = (id: number) => (photoIds.length > 1 ? `第 ${photoIds.indexOf(id) + 1} 張${name}` : name)
  return (
    <>
      <div className="photo-grid photo-grid--whole">
        {photoIds.map((id) => (
          <figure key={id} className="photo-grid__item">
            <a href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(sharePhotoUrl(token, id))} alt={name} loading="lazy" />
            </a>
            {removableIds.includes(id) && (
              <button type="button" className="button button--small button--danger-text" aria-label={`刪除${label(id)}`} onClick={() => setDeleting(id)}>
                刪除
              </button>
            )}
          </figure>
        ))}
      </div>
      {deleting !== null && photoIds.includes(deleting) && (
        <DeleteConfirm key={deleting} label={label(deleting)} onDelete={async () => onUpdated(await crewShareApi.removeCrewDonePhoto(token, deleting))} onCancel={() => setDeleting(null)} />
      )}
    </>
  )
}

export default OwnPhotoGrid
