import { useState } from 'react'
import { setPayNotices } from '../../api/payNotices.ts'
import type { PayNotice, PayNoticeState } from '../../api/types.ts'
import { paidNotice } from '../../lib/payouts.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import type { WrapUpItem } from '../../lib/wrapUp.ts'
import type { Settled } from '../../lib/wrapUpLog.ts'
import { errorMessage } from '../../api/request.ts'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import type { RowTools } from './WrapUpRow.tsx'

export type PayNoticeItem = Extract<WrapUpItem, { kind: 'payNotice' }>

function settledAs(state: Exclude<PayNoticeState, 'waiting'>, { name, items }: PayNotice, sending: Promise<unknown>): Settled {
  return {
    text: state === 'told' ? `付款通知傳給${name}了` : `不用通知${name}`,
    undo: async () => {
      await sending
      await setPayNotices(items, 'waiting')
    },
  }
}

async function notNeeded(notice: PayNotice): Promise<Settled> {
  await setPayNotices(notice.items, 'notNeeded')
  return settledAs('notNeeded', notice, Promise.resolve())
}

function PayNoticeActions({ notice, tools: { busy, act, settle } }: { notice: PayNotice; tools: RowTools }) {
  return (
    <div className="wrap-row__actions">
      <LineShareLink className="button button--line" label={`LINE 傳付款通知：${notice.name}`} message={paidNotice(notice)} onShared={() => settle(settledAs('told', notice, setPayNotices(notice.items, 'told').catch(() => undefined)))}>
        LINE 傳付款通知
      </LineShareLink>
      <button type="button" className="button button--secondary" aria-label={`不用通知：${notice.name}`} disabled={busy} onClick={() => act(() => notNeeded(notice))}>
        不用通知
      </button>
    </div>
  )
}

export function NobodyNeedsNotice({ items, onSettled }: { items: PayNoticeItem[]; onSettled: (item: PayNoticeItem, settled: Settled) => void }) {
  const { busy, run } = useSingleRun()
  const [error, setError] = useState('')

  if (items.length < 2) {
    return null
  }

  const settleAll = () =>
    run(async () => {
      setError('')
      try {
        await setPayNotices(items.flatMap(({ notice }) => notice.items), 'notNeeded')
        items.forEach((item) => onSettled(item, settledAs('notNeeded', item.notice, Promise.resolve())))
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  return (
    <li className="wrap-row">
      <button type="button" className="button button--quiet" disabled={busy} onClick={() => void settleAll()}>
        這 {items.length} 位都不用通知
      </button>
      <ErrorText message={error} />
    </li>
  )
}

export default PayNoticeActions
