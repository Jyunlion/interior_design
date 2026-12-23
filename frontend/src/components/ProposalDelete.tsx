import { useState } from 'react'
import DeleteConfirm from './DeleteConfirm.tsx'

type Props = {
  label: string
  action?: string
  actionLabel?: string
  linkSent?: boolean
  consequence?: string
  onDelete: () => Promise<unknown>
}

function ProposalDelete({ label, action = '刪除這一版', actionLabel, linkSent, consequence, onDelete }: Props) {
  const [asked, setAsked] = useState<'never' | 'open' | 'cancelled'>('never')

  if (asked === 'open') {
    return <DeleteConfirm label={label} linkSent={linkSent} consequence={consequence} onDelete={onDelete} onCancel={() => setAsked('cancelled')} />
  }
  return (
    <button type="button" className="button button--danger-text button--small" aria-label={actionLabel} autoFocus={asked === 'cancelled'} onClick={() => setAsked('open')}>
      {action}
    </button>
  )
}

export default ProposalDelete
