import type { ShareView } from '../../api/types.ts'

export type Updated = (view: ShareView, told?: string) => void

export type UpdateProps = { token: string; onUpdated: Updated }
