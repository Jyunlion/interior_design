import { createContext, type RefObject, useContext, useEffect, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { clientTodosTitleId } from './clientTodoList.ts'
import { openFoldAndFocus } from './openFold.ts'
import { revealWhenSettled } from './reveal.ts'

export type ProgressVisit = { token: string; here: boolean; asking: boolean }

export type DocumentPlace = 'todo' | 'record'

type DocumentState = { progress: string; asking?: boolean }

export const noProgressVisit: ProgressVisit = { token: '', here: false, asking: false }

export const ProgressVisitContext = createContext<ProgressVisit>(noProgressVisit)

export function useProgressVisit(): ProgressVisit {
  return useContext(ProgressVisitContext)
}

const putOffByVisit = new Map<string, ReadonlySet<string>>()

export function putOffIn(progress: string): ReadonlySet<string> {
  return putOffByVisit.get(progress) ?? new Set()
}

export function putOff(progress: string, key: string): void {
  putOffByVisit.set(progress, new Set([...putOffIn(progress), key]))
}

let headedFor = ''

export function headFor(place: string): void {
  headedFor = place
}

export function isHeadedFor(place: string): boolean {
  return headedFor === place
}

export function openedKey(place: DocumentPlace, token: string): string {
  return `${place}:${token}`
}

export function documentState({ token }: ProgressVisit, asking = false): DocumentState | undefined {
  return token ? { progress: token, asking } : undefined
}

function stateText(state: unknown, field: 'progress' | 'opened'): string {
  const value = typeof state === 'object' && state !== null ? (state as Record<string, unknown>)[field] : undefined
  return typeof value === 'string' ? value : ''
}

export function visitFromState(state: unknown): ProgressVisit {
  const token = stateText(state, 'progress')
  return token ? { token, here: false, asking: (state as DocumentState).asking === true } : noProgressVisit
}

export function useArrival(heading: RefObject<HTMLElement | null>): void {
  const arrivedByLink = useNavigationType() !== 'POP'
  const { token, asking } = visitFromState(useLocation().state)
  const [fresh] = useState(arrivedByLink && Boolean(token) && !asking)
  useEffect(() => {
    if (fresh) {
      window.scrollTo(0, 0)
      heading.current?.focus({ preventScroll: true })
    }
  }, [fresh, heading])
}

function showOpened(opened: string): void {
  const link = [...document.querySelectorAll<HTMLElement>('[data-opened]')].find((candidate) => candidate.dataset.opened === opened)
  if (link) {
    const fold = link.closest('details')
    if (fold) {
      fold.open = true
    }
    link.scrollIntoView?.({ block: 'center' })
    link.focus({ preventScroll: true })
    return
  }
  const heading = document.getElementById(clientTodosTitleId)
  window.scrollTo(0, 0)
  heading?.scrollIntoView?.({ block: 'nearest' })
  heading?.focus({ preventScroll: true })
}

export function useReturnedFrom(): void {
  const [arrival] = useState(useLocation())
  const navigate = useNavigate()
  const opened = stateText(arrival.state, 'opened')
  const [place] = useState(() => headedFor)
  useEffect(() => {
    if (place) {
      headFor('')
      void navigate(arrival, { replace: true, state: null })
      openFoldAndFocus(place)
      const landing = document.getElementById(place)
      return landing ? revealWhenSettled(landing) : undefined
    }
    if (opened) {
      void navigate(arrival, { replace: true, state: null })
      showOpened(opened)
    }
    return undefined
  }, [arrival, opened, place, navigate])
}
