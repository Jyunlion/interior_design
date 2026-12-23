import type { Needed } from '../lib/useLoaded.ts'
import { useSettled } from '../lib/useSettledLoad.ts'

type Props = { need: Needed; loading?: string; failed: string }

const slowMs = 600

function LookupNote({ need, loading, failed }: Props) {
  const slow = useSettled(need.phase === 'loading', slowMs, false)
  if (need.phase === 'failed') {
    return (
      <p className="notice notice--action" role="status">
        <span>{failed}</span>
        <button type="button" className="button button--quiet button--small" onClick={need.reload}>
          再試一次
        </button>
      </p>
    )
  }
  return loading && slow && need.phase === 'loading' ? (
    <p className="hint" role="status">
      {loading}
    </p>
  ) : null
}

export default LookupNote
