import type { ReactNode } from 'react'
import { SheetActionsContext, useSheetActionRegistry } from '../../lib/sheetActions.ts'

function SheetActions({ children }: { children: ReactNode }) {
  return <SheetActionsContext value={useSheetActionRegistry()}>{children}</SheetActionsContext>
}

export default SheetActions
