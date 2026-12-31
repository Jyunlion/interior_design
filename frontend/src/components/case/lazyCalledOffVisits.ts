import { lazyPage } from '../../lib/lazyPage.ts'

export const CalledOffVisits = lazyPage(() => import('./CalledOffVisits.tsx'))
