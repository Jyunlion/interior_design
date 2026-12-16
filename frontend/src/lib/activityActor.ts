import type { Activity } from '../api/types.ts'

export function activityActor(activity: Pick<Activity, 'by' | 'clientName'>): string {
  const by = activity.by.trim()
  const client = activity.clientName?.trim() ?? ''
  if (!client || client === by) {
    return by || client
  }
  return by ? `${client}（${by}）` : client
}
