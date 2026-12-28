import type { ShareStopNotice } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { lineShareUrl } from '../../lib/share.ts'
import { noticeStatus } from '../../lib/stopNoticeStatus.ts'
import { stopNoticeForwardText, resumeBannerText } from '../../lib/stopNoticeOnLinks.ts'
import DayRangeText from './DayRangeText.tsx'

type Props = { notices?: ShareStopNotice[]; caseName?: string }

function ResumeBanner({ notice, resumesOn }: { notice: ShareStopNotice; resumesOn: string }) {
  return (
    <section className="notice notice--warning stop-notice" role="status" aria-label={notice.title}>
      <p className="stop-notice__title">
        <strong>{resumeBannerText(notice, resumesOn)}</strong>
      </p>
      {notice.caseNames && notice.caseNames.length > 0 && <p>案件：{notice.caseNames.join('、')}</p>}
    </section>
  )
}

function StopBanner({ notice, caseName, today }: { notice: ShareStopNotice; caseName: string; today: string }) {
  return (
    <section className="notice notice--warning stop-notice" role="status" aria-label={notice.title}>
      <p className="stop-notice__title">
        <strong>{notice.title}</strong>
        <span className="badge badge--warning">{noticeStatus(notice, today).text}</span>
      </p>
      <p className="stop-notice__dates"><DayRangeText startsOn={notice.startsOn} endsOn={notice.endsOn} />停工</p>
      {notice.caseNames && notice.caseNames.length > 0 && <p>影響案件：{notice.caseNames.join('、')}</p>}
      {notice.message && <p className="stop-notice__message">{notice.message}</p>}
      <a className="button button--line button--small no-print" href={lineShareUrl(stopNoticeForwardText(notice, caseName))} target="_blank" rel="noreferrer">
        用 LINE 轉傳
      </a>
    </section>
  )
}

function StopNoticeBanners({ notices = [], caseName = '' }: Props) {
  if (notices.length === 0) {
    return null
  }
  const today = todayInTaipei()
  return (
    <div className="stack stop-notices">
      {notices.map((notice, index) =>
        notice.resumesOn ? (
          <ResumeBanner key={`${index}-${notice.title}`} notice={notice} resumesOn={notice.resumesOn} />
        ) : (
          <StopBanner key={`${index}-${notice.title}`} notice={notice} caseName={caseName} today={today} />
        ),
      )}
    </div>
  )
}

export default StopNoticeBanners
