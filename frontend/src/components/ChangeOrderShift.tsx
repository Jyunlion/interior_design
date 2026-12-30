import { Suspense, useRef, useState } from 'react'
import type { ChangeOrder, ChangeOrderShift as Shift } from '../api/types.ts'
import { quotesApi } from '../api/quotes.ts'
import { errorMessage } from '../api/request.ts'
import { todayInTaipei } from '../lib/format.ts'
import ErrorText from './ErrorText.tsx'
import { ShiftSheet } from './schedule/lazyShift.ts'

type Props = { order: ChangeOrder; shift: Shift; quiet: boolean; onSettled: (text: string) => void }

function ChangeOrderShift({ order, shift, quiet, onSettled }: Props) {
  const [open, setOpen] = useState(false)
  const [shifted, setShifted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const opener = useRef<HTMLButtonElement>(null)
  const { visitId, caseName, startsOn, endsOn, orderIds, extraDays } = shift

  async function dismiss() {
    setBusy(true)
    try {
      await Promise.all(orderIds.map((id) => quotesApi.settleChangeOrderShift(id)))
      onSettled('已記下，排程不動')
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  function close() {
    setOpen(false)
    if (shifted) {
      onSettled('排程已順延')
    }
  }

  return (
    <section className="notice notice--warning stack" aria-label="順延排程">
      <strong>業主同意{orderIds.length > 1 && ` ${orderIds.length} 張變更單共`}加 {extraDays} 天，後面的師傅還是原本的日期</strong>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy || shifted} onClick={() => void dismiss()}>
          不用順延
        </button>
        <button ref={opener} type="button" className={`button ${quiet ? 'button--secondary' : 'button--primary'}`} disabled={busy} onClick={() => setOpen(true)}>
          看順延後的日期
        </button>
      </div>
      <ErrorText message={error} />
      {open && (
        <Suspense fallback={null}>
          <ShiftSheet
            start={{ target: { visit: { id: visitId, caseId: order.caseId, caseName }, dates: { startsOn, endsOn }, changeOrderIds: orderIds }, onShifted: () => setShifted(true), onUndone: () => setShifted(false) }}
            today={todayInTaipei()}
            opener={opener}
            onChanged={() => undefined}
            onTold={() => undefined}
            onClose={close}
          />
        </Suspense>
      )}
    </section>
  )
}

export default ChangeOrderShift
