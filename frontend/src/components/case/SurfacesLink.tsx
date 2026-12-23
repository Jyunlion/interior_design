import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { surfacesApi } from '../../api/client.ts'
import { scheduleSummary, surfacesPath } from '../../lib/surfaces.ts'

const about = '每個空間的地板、牆面、天花、踢腳用什麼、多少面積'

function SurfacesLink({ caseId, from }: { caseId: number; from?: 'selections' }) {
  const [detail, setDetail] = useState(about)

  useEffect(() => {
    let active = true
    surfacesApi
      .get(caseId)
      .then((schedule) => active && setDetail(schedule.finishes.length > 0 ? scheduleSummary(schedule) : about))
      .catch(() => active && setDetail(about))
    return () => {
      active = false
    }
  }, [caseId])

  return (
    <Link className="group__link measure-link" to={surfacesPath(caseId, from)}>
      <span className="group__main">
        <span className="group__title">面材表</span>
        <span className="muted">{detail}</span>
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

export default SurfacesLink
