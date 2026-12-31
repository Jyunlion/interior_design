import { Link } from 'react-router'
import type { ChangeOrder } from '../../api/types.ts'
import { revisedByText } from '../../lib/changeRevisions.ts'
import '../../styles/change-start.css'

type NoticeProps = { orderId: number; number: number; label?: string; className: string; children: string }

function RevisionNotice({ orderId, number, label, className, children }: NoticeProps) {
  return (
    <section className={`notice notice--action no-print ${className}`} aria-label={label}>
      <span>{children}</span>
      <Link className="button button--quiet button--small" to={`/change-orders/${orderId}`}>
        看 #{number}
      </Link>
    </section>
  )
}

function ChangeRevisions({ order: { status, revises, revisedBy } }: { order: Pick<ChangeOrder, 'status' | 'revises' | 'revisedBy'> }) {
  return (
    <>
      {revises && (
        <RevisionNotice orderId={revises.id} number={revises.number} label="業主為什麼退回" className={status === 'draft' ? 'notice--warning change-declined' : ''}>
          {`改自業主退回的 #${revises.number}：${revises.rejectReason || '沒寫原因'}`}
        </RevisionNotice>
      )}
      {revisedBy && (
        <RevisionNotice orderId={revisedBy.id} number={revisedBy.number} className="">
          {revisedByText(revisedBy)}
        </RevisionNotice>
      )}
    </>
  )
}

export default ChangeRevisions
