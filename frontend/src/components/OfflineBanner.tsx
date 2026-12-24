import { Suspense } from 'react'
import { useOnline } from '../lib/network.ts'
import { probablySignedIn } from '../lib/sessionHint.ts'
import { useKept } from '../offline/keptData.ts'
import { KeptNotice } from '../offline/lazy.ts'

function OfflineBanner() {
  const online = useOnline()
  const since = useKept('since')
  if (since) {
    return (
      <Suspense>
        <KeptNotice since={since} />
      </Suspense>
    )
  }
  if (online) {
    return null
  }
  return (
    <div className="offline-banner" role="status">
      目前離線：{probablySignedIn() ? '用「＋」記的，連上後會自動存' : '照片會在恢復連線後自動上傳，請先不要關閉頁面'}；其他資料請等恢復連線再按儲存
    </div>
  )
}

export default OfflineBanner
