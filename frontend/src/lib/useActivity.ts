import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { Activity } from '../api/types.ts'
import { caseLabel } from './caseLabel.ts'

const dayMs = 24 * 60 * 60 * 1000

export type LoadedActivity = { activities: Activity[]; since: string }

export function useActivity(enabled = true): LoadedActivity {
  const [loaded, setLoaded] = useState<LoadedActivity>({ activities: [], since: '' })

  useEffect(() => {
    if (!enabled) {
      return
    }
    api
      .listActivity()
      .then((activities) => setLoaded({ activities: activities.map((activity) => (activity.archived ? { ...activity, caseName: caseLabel({ caseName: activity.caseName, caseArchived: true }) } : activity)), since: new Date(Date.now() - dayMs).toISOString() }))
      .catch(() => undefined)
  }, [enabled])

  return loaded
}
