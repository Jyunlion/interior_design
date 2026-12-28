import type { NeededCase } from '../../lib/useLoaded.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import MissingCasePage from '../MissingCasePage.tsx'
import PageHeader from '../PageHeader.tsx'

function WalkLoad({ title, load, backTo }: { title: string; load: NeededCase; backTo: string }) {
  if (load.missing) {
    return <MissingCasePage title={title} />
  }
  return (
    <main className="page">
      <PageHeader title={title} backTo={backTo} />
      {load.phase === 'failed' ? <LoadRetryNotice text="缺失沒載入。" onRetry={load.reload} /> : <p className="muted">載入中…</p>}
    </main>
  )
}

export default WalkLoad
