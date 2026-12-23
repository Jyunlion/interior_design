import { useState } from 'react'
import type { Needed } from '../lib/useLoaded.ts'
import { useWhenLoaded } from '../lib/useWhenLoaded.ts'
import DeleteConfirm from './DeleteConfirm.tsx'
import LoadRetryNotice from './LoadRetryNotice.tsx'

type Props = {
  label: string
  action?: string
  actionLabel?: string
  linkSent?: boolean
  consequence?: string
  needs?: Needed[]
  onDelete: () => Promise<unknown>
}

function ProposalDelete({ label, action = '刪除這一版', actionLabel, linkSent, consequence, needs = [], onDelete }: Props) {
  const [asked, setAsked] = useState<'never' | 'open' | 'cancelled'>('never')
  const ask = useWhenLoaded(needs, () => setAsked('open'))

  if (asked === 'open') {
    return <DeleteConfirm label={label} linkSent={linkSent} consequence={consequence} onDelete={onDelete} onCancel={() => setAsked('cancelled')} />
  }
  if (ask.failed) {
    return <LoadRetryNotice text="刪除會影響哪些資料還沒載入，所以還沒刪除。" onRetry={ask.start} skipLabel="先不刪" onSkip={ask.cancel} />
  }
  return (
    <button type="button" className="button button--danger-text button--small" aria-label={ask.waiting ? undefined : actionLabel} autoFocus={asked === 'cancelled'} disabled={ask.waiting} aria-busy={ask.waiting} onClick={ask.start}>
      {ask.waiting ? '處理中…' : action}
    </button>
  )
}

export default ProposalDelete
