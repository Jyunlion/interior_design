import { lazyPage } from '../lib/lazyPage.ts'

export const QuoteVersionDiff = lazyPage(() => import('./QuoteVersionDiff.tsx'))
