import { lazyPage } from '../../lib/lazyPage.ts'

export const DraftSheet = lazyPage(() => import('./DraftSheet.tsx'))
export const DraftBatches = lazyPage(() => import('./DraftBatches.tsx'))
