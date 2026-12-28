import { lazyPage } from '../../lib/lazyPage.ts'
import type { MeasureInPlaceProps } from './MeasureInPlace.tsx'

export const MeasureInPlace = lazyPage<MeasureInPlaceProps>(() => import('./MeasureInPlace.tsx'))
