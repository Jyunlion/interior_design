import { photoUrl, thumbUrl } from '../../api/client.ts'
import type { ConcealedPhotoGroup } from '../../api/types.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import '../../styles/crew-photo-list.css'

const maxTitleLength = 40

function groupTitle(group: ConcealedPhotoGroup): string {
  const name = group.name.split('\n')[0] || '施工日誌'
  return [group.trade, name.length > maxTitleLength ? `${name.slice(0, maxTitleLength)}…` : name].filter(Boolean).join('・')
}

function groupSource(group: ConcealedPhotoGroup): string {
  const from = group.source === 'site_log' ? '施工日誌' : group.crewName
  return [formatPlanDay(group.takenOn), from].filter(Boolean).join('・')
}

function ConcealedPhotos({ groups, hint }: { groups: ConcealedPhotoGroup[]; hint?: string }) {
  if (groups.length === 0) {
    return null
  }
  const count = groups.reduce((sum, group) => sum + group.photoIds.length, 0)
  return (
    <details className="card concealed-photos">
      <summary>
        隱蔽工程照片
        <span className="muted">
          ・{groups.length} 項 {count} 張
        </span>
      </summary>
      {hint && <p className="hint">{hint}</p>}
      {groups.map((group) => (
        <section key={`${group.source}-${group.id}`} className="concealed-photos__group" aria-label={groupTitle(group)}>
          <span className="group__title">{groupTitle(group)}</span>
          <span className="muted">{groupSource(group)}</span>
          <div className="photo-grid">
            {group.photoIds.map((id) => (
              <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
                <img src={thumbUrl(photoUrl(id))} alt={`${groupTitle(group)}照片`} loading="lazy" />
              </a>
            ))}
          </div>
        </section>
      ))}
    </details>
  )
}

export default ConcealedPhotos
