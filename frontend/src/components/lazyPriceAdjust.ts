import { lazyExtra } from '../lib/lazyExtra.ts'
import PriceAdjustNotLoaded from './PriceAdjustNotLoaded.tsx'

export const QuotePriceAdjust = lazyExtra(() => import('./QuotePriceAdjust.tsx'), PriceAdjustNotLoaded)
