import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { scheduleSummary, surfacesPath } from '../../lib/surfaces.ts'
import { casePageApi } from '../../api/casePage.ts'

const about = '每個空間的地板、牆面、天花、踢腳用什麼、多少面積'

function SurfacesLink({ caseId }: { caseId: number }) {
  const [detail, setDetail] = useState(about)

  useEffect(() => {
    let active = true
    casePageApi
      .getSurfaces(caseId)
      .then((schedule) => active && setDetail(schedule.finishes.length > 0 ? scheduleSummary(schedule) : about))
      .catch(() => active && setDetail(about))
    return () => {
      active = false
    }
  }, [caseId])

  return (
    <Link className="group__link measure-link" to={surfacesPath(caseId, 'selections')}>
      <span className="group__main">
        <span className="group__title">面材表</span>
        <span className="muted">{detail}</span>
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

export default SurfacesLink
