import { Suspense } from 'react'
import { useLocation } from 'react-router'
import { useOnline } from '../lib/network.ts'
import { probablySignedIn } from '../lib/sessionHint.ts'
import { useKept } from '../offline/keptData.ts'
import { KeptNotice } from '../offline/lazy.ts'

const walkingPath = /^\/cases\/\d+\/(?:walk|showroom)/

function OfflineBanner() {
  const online = useOnline()
  const since = useKept('since')
  const walking = walkingPath.test(useLocation().pathname)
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
      目前離線：{walking ? '這裡記的先留在這支手機，連上後自動存' : probablySignedIn() ? '用「＋」記的，連上後會自動存' : '照片會在恢復連線後自動上傳，請先不要關閉頁面'}{!walking && '；其他資料請等恢復連線再按儲存'}
    </div>
  )
}

export default OfflineBanner
