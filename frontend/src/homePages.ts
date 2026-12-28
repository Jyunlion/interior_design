import { lazyPage } from './lib/lazyPage.ts'

export const DesignerShell = lazyPage(() => import('./DesignerShell.tsx'))
export const LoginPage = lazyPage(() => import('./pages/LoginPage.tsx'))
export const CaseListPage = lazyPage(() => import('./pages/CaseListPage.tsx'))
export const CaseDetailPage = lazyPage(() => import('./pages/CaseDetailPage.tsx'))
