import { lazyPage } from '../../lib/lazyPage.ts'

export const ExpiringWarranty = lazyPage(() => import('./ExpiringWarranty.tsx'))
