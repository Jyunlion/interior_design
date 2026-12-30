import { Link } from 'react-router'
import type { BackupStatus, Studio, StudioLogo } from '../../api/types.ts'
import { daysAwayPath } from '../../lib/awayDays.ts'
import { backupNote, isFormPart, type RowNote, type StudioPart, studioPartTitles, studioRowNote, wordingNote } from '../../lib/studioParts.ts'
import { type OverviewRow, useStudioOverview } from '../../lib/useStudioOverview.ts'
import SampleCaseButton from '../SampleCaseButton.tsx'
import StudioIcon from './StudioIcon.tsx'

type Row = StudioPart | { to: string; title: string; note: OverviewRow; when?: string }

const groups: { title: string; rows: Row[]; inOrder?: boolean }[] = [
  { title: '業主看得到的', rows: ['brand', 'contact', 'bank'] },
  { title: '傳 LINE 的訊息', rows: ['wording'] },
  { title: '報價與開銷', rows: ['quote', { to: '/money/studio-costs', title: '工作室開銷', note: 'costs' }] },
  {
    title: '範本',
    inOrder: true,
    rows: [
      { to: '/studio/take-over-checks', title: '接手前要看的地方', note: 'takeOverChecks', when: '進場前' },
      { to: '/studio/work-standards', title: '各工種的施工要求', note: 'workStandards', when: '施工中' },
      { to: '/studio/photo-lists', title: '封起來前要拍的照片', note: 'photoLists', when: '封起來前' },
      { to: '/studio/leave-checks', title: '離開前要看的地方', note: 'leaveChecks', when: '離開前' },
      { to: '/studio/care-guides', title: '保養與使用須知', note: 'careGuides', when: '驗收後' },
      { to: '/studio/todo-templates', title: '待辦範本', note: 'todoTemplates', when: '隨時' },
    ],
  },
  { title: '行程', rows: [{ to: '/studio/stop-notices', title: '停工公告', note: 'stopNotices' }, { to: daysAwayPath, title: '我不在的日子', note: 'daysAway' }, 'calendar'] },
  { title: '資料與登入', rows: ['backup', 'devices'] },
]

type Props = { studio: Studio | null; logo: StudioLogo | null; backup: BackupStatus | null; opened: StudioPart | null; query: string }

function StudioPartList({ studio, logo, backup, opened, query }: Props) {
  const overview = useStudioOverview()

  function noteOf(row: Row): RowNote | null {
    if (typeof row !== 'string') {
      return { text: overview[row.note] ?? '' }
    }
    if (isFormPart(row)) {
      return studio && studioRowNote(studio, row, logo)
    }
    if (row === 'wording') {
      return studio && { text: wordingNote(studio) }
    }
    if (row === 'backup') {
      return backup && { text: backupNote(backup) }
    }
    return { text: row === 'calendar' ? (overview.calendar ?? '') : '' }
  }

  return (
    <>
      {groups.map(({ title, rows, inOrder }) => (
        <section key={title} className="stack" aria-label={title}>
          <h2 className="section-title">{title}</h2>
          <ul className={`group${inOrder ? ' studio-steps' : ''}`}>
            {rows.map((row) => {
              const { to, name, shape, when } =
                typeof row === 'string' ? { to: `/studio/${row}${query}`, name: studioPartTitles[row], shape: row, when: undefined } : { to: row.to, name: row.title, shape: row.note, when: row.when }
              const note = noteOf(row)
              return (
                <li key={to}>
                  <Link className="group__link studio-parts__link" to={to} aria-current={row === opened ? 'page' : undefined}>
                    <StudioIcon shape={shape} />
                    <span className="group__main">
                      <span className="group__title">{name}</span>
                      {note?.text && <span className={note.missing ? 'studio-parts__missing' : 'muted'}>{note.text}</span>}
                    </span>
                    <span aria-hidden="true">›</span>
                    {when && <span className="studio-steps__when">{when}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <section className="stack" aria-label="範例案件">
        <h2 className="section-title">範例案件</h2>
        <SampleCaseButton />
      </section>
    </>
  )
}

export default StudioPartList
