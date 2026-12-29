import { useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'

export type AskedVisit = { arrival: string; visit: string }

export function useAskedVisit(): AskedVisit {
  const [params, setParams] = useSearchParams()
  const { key: arrival } = useLocation()
  const [asked, setAsked] = useState<AskedVisit>({ arrival: '', visit: '' })
  const visit = params.get('visit')

  if (visit !== null && asked.arrival !== arrival) {
    setAsked({ arrival, visit })
  }
  useEffect(() => {
    if (visit !== null) {
      setParams((current) => new URLSearchParams([...current].filter(([name]) => name !== 'visit')), { replace: true })
    }
  }, [visit, setParams])
  return asked
}
