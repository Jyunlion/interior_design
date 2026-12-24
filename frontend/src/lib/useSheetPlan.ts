import type { SheetPlanProps } from '../components/desk/SheetPlan.tsx'
import { deskPart } from './deskPart.ts'

export const useSheetPlan = deskPart<SheetPlanProps>(() => import('../components/desk/SheetPlan.tsx'))
