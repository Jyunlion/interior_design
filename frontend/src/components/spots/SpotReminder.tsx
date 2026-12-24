import { Link } from 'react-router'
import { photoSpotsApi, type SpotCase } from '../../api/photoSpots.ts'
import { spotsToShoot, waitingShots } from '../../lib/photoSpots.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useUnsavedDrafts } from '../../lib/useUnsavedDrafts.ts'

function SpotReminder({ of, today }: { of: SpotCase; today: string }) {
  const spots = useLoaded(`photo-spots:${of.id}`, () => photoSpotsApi.listOf(of)).value ?? []
  const left = spotsToShoot(spots, waitingShots(useUnsavedDrafts(), of.id), today)
  if (left.length === 0) {
    return null
  }
  return (
    <Link className="quick-spots" to={`/cases/${of.id}/spots/shoot`} replace>
      <span className="group__main">
        <strong>同角度拍照</strong>
        <span className="quick-spots__names">{left.map((spot) => spot.name).join('、')}</span>
      </span>
      <span className="quick-spots__left">{left.length} 個還沒拍</span>
    </Link>
  )
}

export default SpotReminder
