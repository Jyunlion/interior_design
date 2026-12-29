import { Link } from 'react-router'
import type { NeighborNotice, NoticeChange, NoticeGap } from '../../api/types.ts'
import { formatDay, formatDayRange } from '../../lib/dateText.ts'

const changeText: Record<NoticeChange, string> = { period: '施工期間', hours: '施工時間', noisy: '會吵的日子' }

const gapText: Record<NoticeGap, { text: string; link?: string; tab?: string }> = {
  schedule: { text: '還沒排工班，不知道哪幾天施工。', link: '去排工班', tab: '?tab=schedule' },
  over: { text: '排好的日期都過了，公告上會是舊的日期。', link: '去改排程', tab: '?tab=schedule' },
  hours: { text: '還沒寫可以施工的時間。', link: '去填施工時間', tab: '/edit#case-site' },
  hoursPrivate: { text: '施工時間那一格有電話、密碼或業主姓名，不能貼出去。', link: '去改施工時間', tab: '/edit#case-site' },
  contact: { text: '還沒寫聯絡電話，在這一頁的「聯絡電話」填。' },
}

export function NoticeGaps({ caseId, missing }: { caseId: number; missing: NoticeGap[] }) {
  return (
    <section className="notice notice--warning" aria-labelledby="notice-gaps-title">
      <h2 id="notice-gaps-title">還不能印，先補這些</h2>
      <ul>
        {missing.map((gap) => {
          const { text, link, tab } = gapText[gap]
          return (
            <li key={gap}>
              {text}
              {link && <Link to={`/cases/${caseId}${tab}`}>{link}</Link>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function GivenStatus({ given, busy, onKeep }: { given: NonNullable<NeighborNotice['given']>; busy: boolean; onKeep: () => void }) {
  if (given.changes.length === 0) {
    return <p className="hint">{formatDay(given.on)} 印過或傳過。之後日期改了會提醒你換新的。</p>
  }
  return (
    <section className="notice notice--warning" aria-labelledby="notice-old-title">
      <h2 id="notice-old-title">貼出去的公告是舊的</h2>
      <p>
        {formatDay(given.on)} 印或傳的那張，{given.changes.map((change) => changeText[change]).join('、')}已經改了。
        {given.changes.includes('period') && `原本寫 ${formatDayRange(given.from, given.to)}。`}重印或重傳一次就好。
      </p>
      <button type="button" className="button button--secondary button--small" disabled={busy} onClick={onKeep}>
        不用換，沿用舊的
      </button>
    </section>
  )
}
