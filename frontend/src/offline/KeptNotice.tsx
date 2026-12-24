import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useOnline } from '../lib/network.ts'
import { updatePage, watchUntilCurrent } from './keptCheck.ts'
import '../styles/kept-notice.css'

function KeptNotice({ since }: { since: string }) {
  const online = useOnline()
  const walking = useLocation().pathname.includes('/walk')

  useEffect(() => (online ? watchUntilCurrent() : undefined), [online])

  return (
    <div className="offline-banner kept-notice" role="status">
      <strong className="kept-notice__time">{since.slice(5).replace('-', '/').replace('T', ' ')} 的資料</strong>
      {online ? (
        <button type="button" className="kept-notice__update" onClick={updatePage}>
          更新
        </button>
      ) : (
        <span>沒有網路，{walking ? '這裡記的先留在這支手機，連上後自動存' : '只有「＋」記的會自動存'}</span>
      )}
    </div>
  )
}

export default KeptNotice
