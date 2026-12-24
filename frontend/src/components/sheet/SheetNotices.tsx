import type { ReactNode } from 'react'
import type { SheetNotice } from '../../lib/sheetNotices.ts'
import NoticeRow from './NoticeRow.tsx'
import NoticeStack from './NoticeStack.tsx'

function LeadNotice({ name, title, hint, details, action }: SheetNotice) {
  return (
    <section className="notice notice--warning notice-lead" aria-label={name ?? title}>
      <p className="notice-lead__title">{title}</p>
      {hint}
      {details?.content && (
        <details open={details.open}>
          <summary>{details.label}</summary>
          {details.content}
        </details>
      )}
      {action && <div className="button-row">{action(true)}</div>}
    </section>
  )
}

function OtherNotice({ title, hint, details, action, act }: SheetNotice) {
  if (act) {
    return <NoticeRow title={title} does={act.label} disabled={act.disabled} onSelect={act.onSelect} />
  }
  const more = hint || details?.content || action
  return (
    <NoticeRow title={title}>
      {more && (
        <>
          {hint}
          {details?.content}
          {action && <div className="button-row">{action(false)}</div>}
        </>
      )}
    </NoticeRow>
  )
}

function SheetNotices({ notices, children }: { notices: SheetNotice[]; children?: ReactNode }) {
  const [first, ...rest] = notices
  const leads = first && !first.quiet
  return (
    <NoticeStack>
      {leads && <LeadNotice {...first} />}
      {(leads ? rest : notices).map((notice) => (
        <OtherNotice key={notice.id} {...notice} />
      ))}
      {children}
    </NoticeStack>
  )
}

export default SheetNotices
