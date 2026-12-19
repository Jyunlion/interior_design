import type { ShareStopNotice } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { formatDayRange } from '../../lib/schedule.ts'
import { lineShareUrl } from '../../lib/share.ts'
import { noticeStatus, stopNoticeForwardText } from '../../lib/stopNotices.ts'

type Props = { notices?: ShareStopNotice[]; caseName?: string }

function StopNoticeBanners({ notices = [], caseName = '' }: Props) {
  if (notices.length === 0) {
    return null
  }
  const today = todayInTaipei()
  return (
    <div className="stack stop-notices">
      {notices.map((notice, index) => (
        <section key={`${index}-${notice.title}`} className="notice notice--warning stop-notice" role="status" aria-label={notice.title}>
          <p className="stop-notice__title">
            <strong>{notice.title}</strong>
            <span className="badge badge--warning">{noticeStatus(notice, today).text}</span>
          </p>
          <p className="stop-notice__dates">{formatDayRange(notice.startsOn, notice.endsOn)}停工</p>
          {notice.caseNames && notice.caseNames.length > 0 && <p>影響案件：{notice.caseNames.join('、')}</p>}
          {notice.message && <p className="stop-notice__message">{notice.message}</p>}
          <a className="button button--line button--small no-print" href={lineShareUrl(stopNoticeForwardText(notice, caseName))} target="_blank" rel="noreferrer">
            用 LINE 轉傳
          </a>
        </section>
      ))}
    </div>
  )
}

export default StopNoticeBanners
