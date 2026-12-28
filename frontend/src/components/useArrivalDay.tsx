import { useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { MaterialOrder } from '../api/types.ts'
import { materialOrderAlert, materialOrderHoldsUpCrew, materialOrderToInput } from '../lib/materialOrders.ts'
import ErrorText from './ErrorText.tsx'
import { selectionsApi } from '../api/selections.ts'
import { errorMessage } from '../api/request.ts'
import { formatDay } from '../lib/dateText.ts'
import { schedulePath } from '../lib/casePlaces.ts'

type Props = { order: MaterialOrder; today: string; onSaved: (order: MaterialOrder) => void }

export type ArrivalDay = { choosing: boolean; warns: boolean; start: () => void; panel: ReactNode }

const dayText = (day: string) => (day ? formatDay(day) : '未定')

export function useArrivalDay({ order, today, onSaved }: Props): ArrivalDay {
  const [before, setBefore] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [says, setSays] = useState('')
  const [error, setError] = useState('')
  const lastSave = useRef(Promise.resolve())
  const newest = useRef(0)
  const errorId = useId()
  const choosing = before !== null
  const tooEarly = typed !== '' && typed < order.orderedOn
  const warns = choosing && says !== '' && materialOrderHoldsUpCrew(order, today)

  function start() {
    setBefore(order.expectedOn)
    setTyped(order.expectedOn)
    setSays('')
    setError('')
  }

  function save(expectedOn: string, done: string) {
    const mine = ++newest.current
    setError('')
    lastSave.current = lastSave.current.then(async () => {
      if (mine !== newest.current) {
        return
      }
      try {
        const saved = await selectionsApi.updateMaterialOrder(order.id, { ...materialOrderToInput(order), expectedOn })
        onSaved(saved)
        setSays(done)
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
  }

  function choose(day: string) {
    setTyped(day)
    setError('')
    if (day !== '' && day >= order.orderedOn && day !== order.expectedOn) {
      save(day, `✓ 到貨日改成 ${dayText(day)}`)
    }
  }

  function undo() {
    const day = before ?? ''
    setTyped(day)
    save(day, `✓ 已改回 ${dayText(day)}`)
  }

  const panel = choosing && (
    <div className="stack" role="group" aria-label={`改到貨日：${order.item}`}>
      <label className="field">
        <span>預計到貨日</span>
        <input
          autoFocus
          className="input"
          type="date"
          min={order.orderedOn}
          value={typed}
          aria-invalid={error !== '' || undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => choose(event.target.value)}
          onBlur={() => tooEarly && setError(`不能早於下訂日 ${formatDay(order.orderedOn)}`)}
        />
      </label>
      {error && (
        <div id={errorId}>
          <ErrorText message={error} />
        </div>
      )}
      {says && !error && (
        <p className="notice notice--done notice--action" role="status">
          <span>{says}</span>
          {order.expectedOn !== before && (
            <button type="button" className="button button--quiet button--small" aria-label={`復原到貨日：${order.item}`} onClick={undo}>
              復原
            </button>
          )}
        </p>
      )}
      {warns && (
        <div className="notice notice--danger notice--action" role="alert">
          <span>{materialOrderAlert(order, today)}</span>
          {order.crewVisitId !== undefined && (
            <Link className="button button--secondary button--small" to={schedulePath(order.caseId, order.crewVisitId)}>
              改{order.trade}進場日
            </Link>
          )}
        </div>
      )}
    </div>
  )
  return { choosing, warns, start, panel }
}
