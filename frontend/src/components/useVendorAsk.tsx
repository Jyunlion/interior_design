import { useState, type ReactNode } from 'react'
import { siteMaterialsApi } from '../api/siteMaterials.ts'
import type { MaterialOrder, MaterialOrderAsk } from '../api/types.ts'
import { formatShortDate } from '../lib/format.ts'
import ErrorText from './ErrorText.tsx'
import type { ItemAction } from './ItemActionsMenu.tsx'
import { errorMessage } from '../api/request.ts'

type Asked = { before: MaterialOrderAsk[]; what: string }

type VendorAsk = { ask: (orders: MaterialOrder[]) => void; forget: (order: MaterialOrder) => ItemAction[]; notice: ReactNode }

export function useVendorAsk({ today, onSaved }: { today: string; onSaved: (orders: MaterialOrder[]) => void }): VendorAsk {
  const [asked, setAsked] = useState<Asked | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(asks: MaterialOrderAsk[], after: Asked | null) {
    setBusy(true)
    try {
      onSaved((await siteMaterialsApi.setAsked(asks)).orders)
      setAsked(after)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  function ask(orders: MaterialOrder[]) {
    const before = orders.map(({ id, askedOn = '' }) => ({ id, askedOn }))
    const what = orders.length === 1 ? orders[0].item : `${orders.length} 項`
    void save(before.map(({ id }) => ({ id, askedOn: today })), { before, what })
  }

  function forget({ id, askedOn }: MaterialOrder): ItemAction[] {
    return askedOn ? [{ label: `取消「${formatShortDate(askedOn)} 問過」`, disabled: busy, onSelect: () => void save([{ id, askedOn: '' }], null) }] : []
  }

  const notice = (asked || error) && (
    <>
      {asked && (
        <p className="notice notice--done notice--action" role="status">
          <span>✓ 記下今天問過{asked.before.length > 1 ? ` ${asked.what}` : ''}</span>
          <button type="button" className="button button--quiet button--small" aria-label={`復原問過：${asked.what}`} disabled={busy} onClick={() => void save(asked.before, null)}>
            復原
          </button>
        </p>
      )}
      <ErrorText message={error} />
    </>
  )
  return { ask, forget, notice }
}
