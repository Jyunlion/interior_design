import { createContext, use, useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useLatestCallback } from './useLatestCallback.ts'

export type SheetAction = { id: string; label: string; order: number; main: boolean; disabled: boolean; onSelect: () => void }

type Registry = { actions: SheetAction[]; add: (action: SheetAction) => () => void }

export const SheetActionsContext = createContext<Registry | null>(null)

export function useSheetActionRegistry(): Registry {
  const [actions, setActions] = useState<SheetAction[]>([])
  const add = useCallback((action: SheetAction) => {
    setActions((current) => [...current, action].sort((a, b) => a.order - b.order))
    return () => setActions((current) => current.filter((other) => other !== action))
  }, [])
  return useMemo(() => ({ actions, add }), [actions, add])
}

export function useSheetActions(): SheetAction[] {
  return use(SheetActionsContext)?.actions ?? []
}

type Offered = { label: string; order: number; main?: boolean; disabled?: boolean; onSelect: () => void }

export function useSheetAction({ label, order, main = false, disabled = false, onSelect }: Offered): void {
  const id = useId()
  const select = useLatestCallback(onSelect)
  const add = use(SheetActionsContext)?.add
  useEffect(() => add?.({ id, label, order, main, disabled, onSelect: select }), [add, id, label, order, main, disabled, select])
}
