import { type ComponentProps, type KeyboardEvent, type MouseEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import type { ScheduledCrew, WorkCalendar } from '../../api/types.ts'
import { bookDaysPath, canChange, changedDates, datesWithLength, draggedChange, isChanged, pickedDays, type PickedDays, proposedClash, type ProposedVisit, proposedSpan, stepChange, unchanged, type VisitChange, type VisitEdge, workDaysOf } from '../../lib/scheduleDrag.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import ScheduleBoard from './ScheduleBoard.tsx'

type Props = Omit<ComponentProps<typeof ScheduleBoard>, 'desk'> & {
  crews: ScheduledCrew[]
  calendarOf: (caseId: number) => WorkCalendar | undefined
  proposed: ProposedVisit | null
  openCrewId?: number
}

type VisitDrag = { crew: ScheduledCrew; change: VisitChange }
type DaysDrag = { caseId: number; from: number; to: number; days: PickedDays }
type Drag = VisitDrag | DaysDrag

type Grabbed = { crew: ScheduledCrew; edge: VisitEdge } | { caseId: number; day: number }
type Press = { pointerId: number; touch: boolean; x: number; y: number; column: number; element: HTMLElement; grabbed: Grabbed; dragging: boolean; hold?: number }

const mouseSlack = 5
const touchSlack = 10
const holdMs = 350

function DeskBoard({ crews, calendarOf, proposed, openCrewId, ...board }: Props) {
  const { rows, dates, today, onOpen } = board
  const area = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLParagraphElement>(null)
  const press = useRef<Press | null>(null)
  const ignoresClick = useRef(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const navigate = useNavigate()

  const shownVisit = drag && 'crew' in drag ? { crew: drag.crew, dates: changedDates(drag.crew, calendarOf(drag.crew.caseId), drag.change) } : proposed
  const calendar = shownVisit ? calendarOf(shownVisit.crew.caseId) : undefined
  const clash = shownVisit && proposedClash(shownVisit, calendar, crews, dates)
  const picked = drag && 'days' in drag ? drag : null
  const text = !drag ? '' : picked ? datesWithLength(picked.days, picked.days.workDays) : shownVisit ? datesWithLength(shownVisit.dates, workDaysOf(shownVisit.crew, calendar, shownVisit.dates)) : ''
  const clashText = drag && !picked && clash?.sites ? `撞期：也排在${clash.sites}` : ''

  function columnAt(clientX: number): number {
    const first = area.current?.querySelector('[data-day]')?.getBoundingClientRect()
    return first?.width ? (clientX - first.left) / first.width : 0
  }

  function dragTo(clientX: number, { grabbed, column }: Press): Drag | null {
    const now = columnAt(clientX)
    if ('crew' in grabbed) {
      const { crew, edge } = grabbed
      return { crew, change: draggedChange(crew, calendarOf(crew.caseId), edge, Math.round(now - column), today) }
    }
    return daysFrom(grabbed.caseId, grabbed.day, Math.min(dates.length - 1, Math.max(0, Math.floor(now))))
  }

  function daysFrom(caseId: number, from: number, to: number): DaysDrag | null {
    const days = pickedDays(rows.find((row) => row.caseId === caseId)?.days ?? [], from, to)
    return days && { caseId, from, to, days }
  }

  function grabbedAt(target: Element): { element: HTMLElement; grabbed: Grabbed } | null {
    const bar = target.closest<HTMLElement>('[data-visit]')
    if (bar) {
      const crew = crews.find(({ id }) => id === Number(bar.dataset.visit))
      const edge = target.closest('[data-grip]') ? 'extended' : 'moved'
      return crew && canChange(crew, today)[edge] ? { element: bar, grabbed: { crew, edge } } : null
    }
    const cell = target.closest<HTMLElement>('[data-free]')
    return cell && { element: cell, grabbed: { caseId: Number(cell.closest<HTMLElement>('[data-case]')?.dataset.case), day: Number(cell.dataset.free) } }
  }

  function release() {
    window.clearTimeout(press.current?.hold)
    press.current = null
  }

  function cancel() {
    release()
    setDrag(null)
  }

  function startDragging(held: Press) {
    held.dragging = true
    area.current?.setPointerCapture?.(held.pointerId)
    setDrag(dragTo(held.x, held))
  }

  function onPointerDown(event: PointerEvent) {
    ignoresClick.current = false
    const found = event.isPrimary && event.button === 0 && !event.ctrlKey && event.target instanceof Element ? grabbedAt(event.target) : null
    if (!found) {
      return
    }
    cancel()
    const touch = event.pointerType === 'touch'
    const held: Press = { ...found, pointerId: event.pointerId, touch, x: event.clientX, y: event.clientY, column: columnAt(event.clientX), dragging: false }
    if (touch) {
      held.hold = window.setTimeout(() => startDragging(held), holdMs)
    }
    press.current = held
  }

  function onPointerMove(event: PointerEvent) {
    const held = press.current
    if (!held || held.pointerId !== event.pointerId) {
      return
    }
    const away = Math.max(Math.abs(event.clientX - held.x), held.touch ? Math.abs(event.clientY - held.y) : 0)
    if (!held.dragging && held.touch && away > touchSlack) {
      release()
      return
    }
    if (!held.dragging && !held.touch && away > mouseSlack) {
      startDragging(held)
    }
    if (held.dragging) {
      setDrag(dragTo(event.clientX, held))
    }
  }

  function onPointerUp(event: PointerEvent) {
    const held = press.current
    if (!held || held.pointerId !== event.pointerId) {
      return
    }
    const dropped = held.dragging ? dragTo(event.clientX, held) : null
    ignoresClick.current = held.dragging
    cancel()
    if (dropped) {
      settle(dropped, held.element)
    }
  }

  function settle(dropped: Drag, element: HTMLElement) {
    if ('days' in dropped) {
      navigate(bookDaysPath(dropped.caseId, dropped.days))
    } else if (isChanged(dropped.change)) {
      onOpen(dropped, element)
    }
  }

  function onClickCapture(event: MouseEvent) {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-visit], [data-free]') : null
    if (ignoresClick.current || (drag && target)) {
      event.preventDefault()
      event.stopPropagation()
    }
    if (!ignoresClick.current && drag && target) {
      setDrag(null)
      settle(drag, target)
    }
    ignoresClick.current = false
  }

  function onKeyDown(event: KeyboardEvent) {
    ignoresClick.current = false
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const found = step !== 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !press.current && event.target instanceof Element ? event.target.closest<HTMLElement>('[data-visit], [data-free]') : null
    if (!found) {
      return
    }
    if (found.dataset.visit) {
      stepVisit(event, Number(found.dataset.visit), step as 1 | -1)
    } else {
      stepDay(event, found, step)
    }
  }

  function stepVisit(event: KeyboardEvent, crewId: number, step: 1 | -1) {
    const crew = crews.find(({ id }) => id === crewId)
    const edge = event.shiftKey ? 'extended' : 'moved'
    if (!crew || !canChange(crew, today)[edge]) {
      return
    }
    event.preventDefault()
    const change = stepChange(crew, calendarOf(crew.caseId), drag && 'crew' in drag && drag.crew.id === crewId ? drag.change : unchanged, edge, step, today)
    setDrag(isChanged(change) ? { crew, change } : null)
  }

  function stepDay(event: KeyboardEvent, cell: HTMLElement, step: number) {
    event.preventDefault()
    const site = cell.closest<HTMLElement>('[data-case]')
    const caseId = Number(site?.dataset.case)
    const free = [...(site?.querySelectorAll<HTMLElement>('[data-free]') ?? [])]
    const here = Number(cell.dataset.free)
    const at = event.shiftKey && drag && 'days' in drag ? drag.to : here
    const next = free[free.findIndex((day) => Number(day.dataset.free) === at) + step]
    if (!event.shiftKey) {
      setDrag(null)
      next?.focus()
    } else if (next) {
      setDrag(daysFrom(caseId, here, Number(next.dataset.free)))
    }
  }

  const escape = useLatestCallback((event: globalThis.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      ignoresClick.current = press.current !== null
      cancel()
    }
  })
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) {
      return undefined
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [dragging, escape])

  useEffect(() => {
    const board = area.current
    const holdStill = (event: Event) => press.current?.dragging && event.preventDefault()
    const noMenu = (event: Event) => press.current?.touch && event.preventDefault()
    board?.addEventListener('touchmove', holdStill, { passive: false })
    board?.addEventListener('contextmenu', noMenu)
    return () => {
      window.clearTimeout(press.current?.hold)
      board?.removeEventListener('touchmove', holdStill)
      board?.removeEventListener('contextmenu', noMenu)
    }
  }, [])

  useEffect(() => {
    if (openCrewId !== undefined) {
      const bar = area.current?.querySelector('[data-shown-dates]') ?? area.current?.querySelector(`[data-visit="${openCrewId}"]`)
      bar?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  }, [openCrewId])

  useLayoutEffect(() => {
    const shown = area.current?.querySelector('[data-shown-dates]')?.getBoundingClientRect()
    const box = bubble.current
    if (!shown || !box) {
      return
    }
    const half = box.offsetWidth / 2
    const middle = Math.min(window.innerWidth - half - 8, Math.max(half + 8, shown.left + shown.width / 2))
    box.style.left = `${middle - half}px`
    const above = shown.top - box.offsetHeight - 8
    const head = area.current?.querySelector('.board__head')?.getBoundingClientRect().bottom ?? 0
    box.style.top = `${above < head ? shown.bottom + 8 : above}px`
  })

  return (
    <div
      ref={area}
      className={`desk-board${dragging ? ' desk-board--dragging' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={cancel}
      onDragStart={(event) => event.preventDefault()}
      onClickCapture={onClickCapture}
      onKeyDown={onKeyDown}
      onBlur={() => !press.current && setDrag(null)}
    >
      <ScheduleBoard
        {...board}
        desk={{
          proposed: shownVisit && clash && !picked ? { crew: shownVisit.crew, shape: proposedSpan(shownVisit, calendar, dates, clash.days) } : null,
          picked: picked && { caseId: picked.caseId, days: picked.days },
          openCrewId,
        }}
      />
      <p className="visually-hidden" role="status">
        {[text && (picked ? `排工班 ${text}` : `改到 ${text}`), clashText].filter(Boolean).join('，')}
      </p>
      {drag && (
        <p ref={bubble} className="board-bubble" aria-hidden="true">
          <strong>{text}</strong>
          {clashText && <span>{clashText}</span>}
        </p>
      )}
    </div>
  )
}

export default DeskBoard
