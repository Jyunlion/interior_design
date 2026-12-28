import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { refusedPhotos } from '../../lib/refusedPhotos.ts'
import '../../styles/busy-photos.css'

function topDialog(): Element {
  return [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].at(-1) ?? document.body
}

function BusyPhotos() {
  const [place, setPlace] = useState<Element | null>(null)
  const photos = useRef<ReturnType<typeof refusedPhotos>>(undefined)
  const refused = place !== null

  useEffect(() => {
    const watched = refusedPhotos(() => setPlace(topDialog()))
    photos.current = watched
    return watched.stop
  }, [])

  useEffect(() => {
    if (!refused) {
      return
    }
    const observer = new MutationObserver(() => setPlace((current) => current && topDialog()))
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [refused])

  if (!place) {
    return null
  }

  function retry() {
    setPlace(null)
    photos.current?.retry()
  }

  return createPortal(
    <div className="busy-photos notice notice--warning stack no-print" role="alert">
      <p>短時間內開啟太多張照片，有些還沒顯示。請等一分鐘再試，這一頁填的內容都會留著。</p>
      <button type="button" className="button button--primary button--block" onClick={retry}>
        重新載入照片
      </button>
    </div>,
    place,
  )
}

export default BusyPhotos
