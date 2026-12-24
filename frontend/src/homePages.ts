import { lazyPage } from './lib/lazyPage.ts'

export const CaseListPage = lazyPage(() => import('./pages/CaseListPage.tsx'))
export const CaseDetailPage = lazyPage(() => import('./pages/CaseDetailPage.tsx'))
