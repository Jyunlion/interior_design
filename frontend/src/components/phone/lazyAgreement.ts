import { lazyPage } from '../../lib/lazyPage.ts'

export const AgreementForm = lazyPage(() => import('./AgreementForm.tsx'))
