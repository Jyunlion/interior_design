import { lazyPage } from '../../lib/lazyPage.ts'

export const VisitRecords = lazyPage(() => import('./VisitRecords.tsx'))
export const CrewLaborDays = lazyPage(() => import('./CrewLaborDays.tsx'))
