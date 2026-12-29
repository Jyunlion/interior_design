import type { MouseEvent, ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { headFor } from '../../lib/progressVisit.ts'

type Props = { token: string; className: string; label?: ReactNode; place?: string }

function BackToProgress({ token, className, label = '回進度頁', place = '' }: Props) {
  const navigate = useNavigate()

  function goBack(event: MouseEvent) {
    event.preventDefault()
    headFor(place)
    void navigate(-1)
  }

  return (
    <Link className={`${className} no-print`} to={`/s/${token}${place && `#${place}`}`} onClick={goBack}>
      {label}
    </Link>
  )
}

export default BackToProgress
