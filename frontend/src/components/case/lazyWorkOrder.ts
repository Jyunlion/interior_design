import { lazyPage } from '../../lib/lazyPage.ts'

export const WorkOrderForm = lazyPage(() => import('./WorkOrderForm.tsx'))
