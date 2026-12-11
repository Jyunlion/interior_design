import { useOnline } from '../lib/network.ts'

function OfflineBanner() {
  const online = useOnline()
  if (online) {
    return null
  }
  return (
    <div className="offline-banner" role="status">
      目前離線：照片會在恢復連線後自動上傳，請先不要關閉頁面；其他資料請等恢復連線再按儲存
    </div>
  )
}

export default OfflineBanner
