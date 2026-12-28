import type { SharedFailure } from '../../lib/useProgressExtra.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'

function ShareLoading({ failure, onRetry }: { failure: SharedFailure | null; onRetry: () => void }) {
  return (
    <main className="page page--narrow">
      {!failure ? <p className="muted">載入中…</p> : failure.retryable ? <LoadRetryNotice text={failure.message} onRetry={onRetry} /> : <ErrorText message={failure.message} />}
    </main>
  )
}

export default ShareLoading
