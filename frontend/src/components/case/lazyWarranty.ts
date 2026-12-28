import { lazyPage } from '../../lib/lazyPage.ts'

export const WarrantyCheckin = lazyPage(() => import('./WarrantyCheckin.tsx'))
