import type { ShiftNotice } from '../../api/types.ts'
import { leftToTell } from '../../lib/shiftNotices.ts'

function ShiftPending({ notices, onOpen }: { notices: ShiftNotice[]; onOpen: (notice: ShiftNotice, opener: HTMLElement) => void }) {
  return notices.map((notice) => (
    <p key={notice.caseId} className="notice notice--warning notice--action">
      <span>
        {notice.caseName}順延，還有 {leftToTell(notice)} 位沒通知
      </span>
      <button type="button" className="button button--secondary button--small" aria-label={`繼續通知：${notice.caseName}`} onClick={(event) => onOpen(notice, event.currentTarget)}>
        繼續通知
      </button>
    </p>
  ))
}

export default ShiftPending
