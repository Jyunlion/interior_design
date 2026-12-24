import { Link } from 'react-router'

function BoardLink({ to }: { to: string }) {
  return (
    <Link className="button button--secondary button--small" to={to}>
      材質板
    </Link>
  )
}

export default BoardLink
