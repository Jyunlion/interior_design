import { Link } from 'react-router'
import type { PlanPinKind } from '../../api/types.ts'
import { spotLink } from '../../lib/planPins.ts'
import { usePlanSpots } from '../../lib/planSpots.ts'
import '../../styles/plan-spots.css'

type Props = { kind: PlanPinKind; id: number; name: string; look?: 'column' | 'icon' | 'button' }

function PlanSpotLink({ kind, id, name, look = 'column' }: Props) {
  const spots = usePlanSpots()
  const link = spots && spotLink(spots.caseId, spots, { kind, id })
  if (!link) {
    return null
  }
  const text = link.placed ? '在圖上' : '標到圖上'
  const looks = { button: 'button button--quiet button--small', column: 'plan-spot', icon: 'plan-spot plan-spot--icon' }
  return (
    <Link className={`${looks[look]}${link.placed && look !== 'button' ? ' plan-spot--placed' : ''}${!link.placed && look === 'icon' ? ' reveal' : ''}`} to={link.to} aria-label={`${text}：${name}`}>
      {look !== 'button' && (
        <svg viewBox="0 0 20 24" aria-hidden="true" focusable="false">
          <path d="M10 1.5a7.5 7.5 0 0 1 7.5 7.5C17.5 14 10 22.5 10 22.5S2.5 14 2.5 9A7.5 7.5 0 0 1 10 1.5z" />
        </svg>
      )}
      {look !== 'icon' && text}
    </Link>
  )
}

export default PlanSpotLink
