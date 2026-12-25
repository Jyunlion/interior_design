import type { NeededCase } from '../../lib/useLoaded.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import MissingCasePage from '../MissingCasePage.tsx'
import PageHeader from '../PageHeader.tsx'

function SpotLoad({ load, backTo }: { load: NeededCase; backTo: string }) {
  if (load.missing) {
    return <MissingCasePage title="同角度拍照" />
  }
  return (
    <main className="page">
      <PageHeader title="同角度拍照" backTo={backTo} />
      {load.phase === 'failed' ? <LoadRetryNotice text="照片沒載入。" onRetry={load.reload} /> : <p className="muted">載入中…</p>}
    </main>
  )
}

export default SpotLoad
