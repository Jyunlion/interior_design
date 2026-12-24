import type { CrewAssignment } from '../../api/types.ts'
import { missingPhotoItems, owedPhotoItems } from '../../lib/photoLists.ts'
import { concealedPhotoIds, crewLabel, crewsWithConcealedPhotos } from '../../lib/schedule.ts'
import LogFold from './LogFold.tsx'

type Props = {
  crews: CrewAssignment[]
  concealed: boolean
  onConcealed: (concealed: boolean) => void
  onBring?: (crew: CrewAssignment) => void
  schedule: CrewAssignment[]
  day: string
}

function summaryOf(concealed: boolean, owed: number, taken: number): string {
  if (owed > 0) {
    return `還有 ${owed} 項沒拍`
  }
  return concealed ? '有' : taken > 0 ? `師傅拍了 ${taken} 張` : '沒有'
}

function ConcealedFold({ crews, concealed, onConcealed, onBring, schedule, day }: Props) {
  const listed = crews.filter(({ photoItems = [] }) => photoItems.some(({ waived }) => !waived))
  const ready = onBring ? crewsWithConcealedPhotos(schedule, day) : []
  const owed = listed.reduce((sum, { photoItems = [] }) => sum + owedPhotoItems(photoItems).length, 0)
  const taken = ready.reduce((sum, crew) => sum + concealedPhotoIds(crew).length, 0)
  return (
    <LogFold title="隱蔽工程" summary={summaryOf(concealed, owed, taken)} matters={concealed || listed.length > 0 || ready.length > 0}>
      {listed.map((crew) => (
        <div key={crew.id} className="log-concealed" role="group" aria-label={`${crewLabel(crew)}封起來前要拍的`}>
          <span className="hint">{crewLabel(crew)}封起來前要拍</span>
          <ul>
            {(crew.photoItems ?? [])
              .filter(({ waived }) => !waived)
              .map((item) => (
                <li key={item.id}>
                  <span>{item.name}</span>
                  <span className={missingPhotoItems([item]).length > 0 ? 'space-open' : 'muted'}>{item.photoIds.length > 0 ? `✓ ${item.photoIds.length} 張` : '還沒拍'}</span>
                </li>
              ))}
          </ul>
        </div>
      ))}
      {onBring && ready.length > 0 && (
        <>
          <span className="hint">封起來前拍的照片（帶入後，業主進度連結看得到）</span>
          <div className="chip-row">
            {ready.map((crew) => (
              <button key={crew.id} type="button" className="chip-link" onClick={() => onBring(crew)}>
                ＋ {crewLabel(crew)}隱蔽工程・{concealedPhotoIds(crew).length} 張照片
              </button>
            ))}
          </div>
        </>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={concealed} onChange={(event) => onConcealed(event.target.checked)} />
        隱蔽工程（水電配管、防水等封板前）
      </label>
      <p className="hint">隱蔽工程封板後就看不到，一定要留照片。</p>
    </LogFold>
  )
}

export default ConcealedFold
