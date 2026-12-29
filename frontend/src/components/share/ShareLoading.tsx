import { Link } from 'react-router'
import type { SharedFailure } from '../../lib/useProgressExtra.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import LargeTextToggle from './LargeTextToggle.tsx'

type Props = { token: string; title: string; failure: SharedFailure | null; onRetry: () => void }

function ShareLoading({ token, title, failure, onRetry }: Props) {
  if (failure?.notYet) {
    return (
      <main className="page share-page">
        <header className="doc-header">
          <LargeTextToggle />
          <h1>{title}</h1>
        </header>
        <p role="status">{failure.message}</p>
        <Link className="button button--primary button--block" to={`/s/${token}`}>
          回進度頁
        </Link>
      </main>
    )
  }
  return (
    <main className="page page--narrow">
      {!failure ? <p className="muted">載入中…</p> : failure.retryable ? <LoadRetryNotice text={failure.message} onRetry={onRetry} /> : <ErrorText message={failure.message} />}
    </main>
  )
}

export default ShareLoading
