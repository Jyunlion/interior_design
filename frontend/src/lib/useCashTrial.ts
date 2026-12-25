import { useMemo, useState } from 'react'
import type { CashFlow } from '../api/types.ts'
import { applyTrial, withChange, type TrialChange, type TrialResult } from './cashTrial.ts'
import { todayInTaipei } from './format.ts'
import { useUndoableUpdate, type OfferedUndo, type UndoableRemoval } from './useUndoableRemoval.ts'

let kept: { day: string; changes: TrialChange[] | null } = { day: '', changes: null }

export function keepTrial(changes: TrialChange[] | null): void {
  kept = { day: todayInTaipei(), changes }
}

function keptTrial(): TrialChange[] | null {
  return kept.day === todayInTaipei() ? kept.changes : null
}

export type CashTrial = {
  result: TrialResult | null
  removal: UndoableRemoval<TrialChange>
  ended: OfferedUndo
  start: () => void
  end: () => void
  change: (change: TrialChange) => void
}

export function useCashTrial(flow: CashFlow | null): CashTrial {
  const [changes, setChanges] = useState(keptTrial)
  const [dropped, setDropped] = useState<{ changes: TrialChange[]; count: number; times: number }>({ changes: [], count: 0, times: 0 })
  const result = useMemo(() => (flow && changes ? applyTrial(flow, changes) : null), [flow, changes])

  function show(next: TrialChange[] | null) {
    keepTrial(next)
    setChanges(next)
  }

  const removal = useUndoableUpdate(changes ?? [], (update) => show(update(changes ?? [])))

  function end() {
    setDropped(({ times }) => ({ changes: changes ?? [], count: result?.changed.length ?? 0, times: times + 1 }))
    removal.forget()
    show(null)
  }

  function reopen(next: TrialChange[]) {
    setDropped((last) => ({ ...last, changes: [], count: 0 }))
    show(next)
  }

  return {
    result,
    removal: { ...removal, done: '已拿掉' },
    ended: { removedLabel: dropped.count > 0 ? `${dropped.count} 筆試算` : '', removals: dropped.times, undo: () => reopen(dropped.changes), done: '已回到原本，拿掉' },
    start: () => reopen([]),
    end,
    change: (change) => {
      removal.forget()
      show(withChange(changes ?? [], change))
    },
  }
}
