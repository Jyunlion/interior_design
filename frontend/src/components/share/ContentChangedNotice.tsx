import { useContext, useEffect, useRef } from 'react'
import { revealHeading } from '../../lib/reveal.ts'
import { SharedPageContext } from '../../lib/sharedPage.ts'

function ContentChangedNotice({ closed = false }: { closed?: boolean }) {
  const { changed } = useContext(SharedPageContext)
  const notice = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (changed > 0) {
      revealHeading(notice.current)
    }
  }, [changed])

  if (changed === 0) {
    return null
  }
  return (
    <div ref={notice} className="notice notice--warning stack no-print" role="alert" tabIndex={-1}>
      <strong>內容剛更新過，剛才沒有送出</strong>
      {!closed && <p>下面是最新內容，請看過再決定要不要送出。</p>}
    </div>
  )
}

export default ContentChangedNotice
