import { useEffect } from 'react'
import { useOnline } from '../lib/network.ts'
import { updatePage, watchUntilCurrent } from './keptCheck.ts'
import '../styles/kept-notice.css'

function KeptNotice({ since }: { since: string }) {
  const online = useOnline()

  useEffect(() => (online ? watchUntilCurrent() : undefined), [online])

  return (
    <div className="offline-banner kept-notice" role="status">
      <strong className="kept-notice__time">{since.slice(5).replace('-', '/').replace('T', ' ')} 的資料</strong>
      {online ? (
        <button type="button" className="kept-notice__update" onClick={updatePage}>
          更新
        </button>
      ) : (
        <span>沒有網路，只有「＋」記的會自動存</span>
      )}
    </div>
  )
}

export default KeptNotice
