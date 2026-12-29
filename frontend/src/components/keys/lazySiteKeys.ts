import { lazyPage } from '../../lib/lazyPage.ts'

export const SiteKeys = lazyPage(() => import('./SiteKeys.tsx'))
