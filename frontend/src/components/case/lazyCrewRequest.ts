import { lazyPage } from '../../lib/lazyPage.ts'

export const CrewRequestItem = lazyPage(() => import('./CrewRequestItem.tsx'))
