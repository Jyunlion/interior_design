import { Link } from 'react-router'
import { overLimitText } from '../lib/clientLimit.ts'

function OverLimitNote({ over, to }: { over: number; to?: string }) {
  return (
    <>
      <strong className="text-warning">{overLimitText(over)}</strong>
      {to && (
        <Link className="button button--quiet button--small" to={to}>
          接著調
        </Link>
      )}
    </>
  )
}

export default OverLimitNote
