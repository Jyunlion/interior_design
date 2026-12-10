import type { ShareView } from '../../api/types.ts'

export type UpdateProps = { token: string; onUpdated: (view: ShareView) => void }
