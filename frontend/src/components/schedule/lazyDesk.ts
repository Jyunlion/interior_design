import { lazyPage } from '../../lib/lazyPage.ts'

export const DeskBoard = lazyPage(() => import('./DeskBoard.tsx'))
