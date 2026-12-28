import type { MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router'

type Props = { token: string; className: string; label?: string }

function BackToProgress({ token, className, label = '回進度頁' }: Props) {
  const navigate = useNavigate()

  function goBack(event: MouseEvent) {
    event.preventDefault()
    void navigate(-1)
  }

  return (
    <Link className={`${className} no-print`} to={`/s/${token}`} onClick={goBack}>
      {label}
    </Link>
  )
}

export default BackToProgress
