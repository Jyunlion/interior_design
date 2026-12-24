import type { Needed } from '../../lib/useLoaded.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import PageHeader from '../PageHeader.tsx'

function WalkLoad({ title, load, backTo }: { title: string; load: Needed; backTo: string }) {
  return (
    <main className="page">
      <PageHeader title={title} backTo={backTo} />
      {load.phase === 'failed' ? <LoadRetryNotice text="缺失沒載入。" onRetry={load.reload} /> : <p className="muted">載入中…</p>}
    </main>
  )
}

export default WalkLoad
