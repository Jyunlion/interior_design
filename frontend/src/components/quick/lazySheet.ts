import { lazyPage } from '../../lib/lazyPage.ts'
import type { QuickCaptureSheetProps } from './QuickCaptureSheet.tsx'

export const QuickCaptureSheet = lazyPage<QuickCaptureSheetProps>(() => import('./QuickCaptureSheet.tsx'))
