import type { Needed } from '../../lib/useLoaded.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import PageHeader from '../PageHeader.tsx'

function SpotLoad({ load, backTo }: { load: Needed; backTo: string }) {
  return (
    <main className="page">
      <PageHeader title="同角度拍照" backTo={backTo} />
      {load.phase === 'failed' ? <LoadRetryNotice text="照片沒載入。" onRetry={load.reload} /> : <p className="muted">載入中…</p>}
    </main>
  )
}

export default SpotLoad
