import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router'
import { clearQuickNotices, onQuickSend, quickNotices, sendAgain, sendWaitingDrafts, type QuickNotice } from '../../lib/quickSend.ts'
import '../../styles/quick-capture.css'

const shownMs = 8000
const latestShown = 3

function keepWhileBusy(): boolean {
  return document.visibilityState === 'hidden' || document.querySelector('.sheet') !== null
}

function NoticeRow({ notice }: { notice: QuickNotice }) {
  if (notice.refused) {
    return (
      <li className="quick-notice__row" role="alert">
        <span className="group__main">
          <strong>沒存到 {notice.caseName}</strong>
          <span>{notice.refused}</span>
        </span>
        <button type="button" className="button button--secondary button--small" onClick={() => sendAgain(notice.draftId)}>
          再試一次
        </button>
      </li>
    )
  }
  return (
    <li className="quick-notice__row">
      <span className="group__main">
        <strong>✓ 已存到 {notice.caseName}</strong>
        <span className="quick-notice__detail">{notice.detail}</span>
      </span>
      <Link className="quick-notice__link" to={notice.to} onClick={clearQuickNotices}>
        看這筆
      </Link>
    </li>
  )
}

function QuickSender() {
  const notices = useSyncExternalStore(onQuickSend, quickNotices)
  const [checks, setChecks] = useState(0)
  const refused = notices.some((notice) => notice.refused)

  useEffect(() => {
    const send = () => void sendWaitingDrafts()
    send()
    window.addEventListener('online', send)
    document.addEventListener('visibilitychange', send)
    return () => {
      window.removeEventListener('online', send)
      document.removeEventListener('visibilitychange', send)
    }
  }, [])

  useEffect(() => {
    if (notices.length === 0 || refused) {
      return
    }
    const timer = setTimeout(() => (keepWhileBusy() ? setChecks(checks + 1) : clearQuickNotices()), shownMs)
    return () => clearTimeout(timer)
  }, [notices, refused, checks])

  if (notices.length === 0) {
    return null
  }
  const earlier = notices.length - latestShown
  return (
    <aside className="quick-notice" aria-label="自動儲存結果">
      <div className="quick-notice__list" role="status">
        <ul>
          {notices.slice(-latestShown).map((notice) => (
            <NoticeRow key={notice.draftId} notice={notice} />
          ))}
          {earlier > 0 && <li>還有 {earlier} 筆也處理完了</li>}
        </ul>
      </div>
      <button type="button" className="quick-notice__close" aria-label="關閉自動儲存結果" onClick={clearQuickNotices}>
        ✕
      </button>
    </aside>
  )
}

export default QuickSender
