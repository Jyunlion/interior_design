import { useState } from 'react'
import { formatMoney, unbrokenMoney } from '../../lib/format.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import type { UpdateProps } from './updateProps.ts'
import { crewShareApi } from '../../api/crewShare.ts'
import { errorMessage } from '../../api/request.ts'

type Props = UpdateProps & { claim: { id: number; amount: number }; onCorrect: () => void }

function PendingClaimActions({ token, claim, onUpdated, onCorrect }: Props) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reloadWhenChanged = useReloadWhenChanged()

  async function withdraw() {
    setBusy(true)
    try {
      onUpdated(await crewShareApi.withdrawCrewClaim(token, claim.id), '✓ 已撤回')
    } catch (failure) {
      if (!(await reloadWhenChanged(failure))) {
        setError(errorMessage(failure))
        setBusy(false)
      }
    }
  }

  if (!asking) {
    return (
      <div className="button-row no-print">
        <button type="button" className="button button--secondary button--small" aria-label={`修改請款 ${formatMoney(claim.amount)}`} onClick={onCorrect}>
          修改請款
        </button>
        <button type="button" className="button button--quiet button--small" aria-label={`撤回請款 ${formatMoney(claim.amount)}`} onClick={() => setAsking(true)}>
          撤回請款
        </button>
      </div>
    )
  }
  return (
    <div className="notice notice--warning stack no-print" role="group" aria-label="撤回這筆請款">
      <p>撤回後設計師就不會處理這筆 {unbrokenMoney(claim.amount)}。</p>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={() => setAsking(false)}>
          不撤回
        </button>
        <button type="button" className="button button--danger" disabled={busy} onClick={withdraw}>
          確定撤回
        </button>
      </div>
    </div>
  )
}

export default PendingClaimActions
