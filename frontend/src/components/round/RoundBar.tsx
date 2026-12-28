import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { whenSaved } from '../../api/request.ts'
import { whenPageReady } from '../../lib/pageWork.ts'
import { loadRoundList } from '../../lib/roundList.ts'
import { roundView, type RoundStop, type RoundView } from '../../lib/roundStops.ts'
import { endRound, type RoundList, type TaskRound } from '../../lib/taskRound.ts'
import '../../styles/task-round.css'

const settleMs = 1200

type Trip = { step: number; keys: string[] }

type Walked = { trips: Trip[]; here: number; seen: number[] }

function openedTrip({ tasks, openedKey }: TaskRound): Trip {
  const items = tasks.flatMap((task) => task.items)
  const opened = items.find(({ key }) => key === openedKey)
  return { step: 0, keys: items.filter(({ to }) => to === opened?.to).map(({ key }) => key) }
}

function startedUrgent({ tasks, openedKey }: TaskRound): boolean {
  return tasks.some(({ place, items }) => place === 'now' && items.some(({ key }) => key === openedKey))
}

function useFreshList(round: TaskRound): RoundList {
  const [list, setList] = useState<RoundList>(round)
  useEffect(() => {
    let pause: number | undefined
    let savedAgain = false
    let asked = 0
    let shown = 0
    let over = false
    const refresh = () => {
      const mine = ++asked
      loadRoundList().then(
        (loaded) => {
          if (!over && mine > shown) {
            shown = mine
            setList(loaded)
          }
        },
        () => undefined,
      )
    }
    const refreshThenPause = () => {
      savedAgain = false
      refresh()
      pause = window.setTimeout(() => {
        pause = undefined
        if (savedAgain) {
          refreshThenPause()
        }
      }, settleMs)
    }
    const stopFirst = whenPageReady(refresh)
    const stop = whenSaved(() => {
      if (pause === undefined) {
        refreshThenPause()
      } else {
        savedAgain = true
      }
    })
    return () => {
      over = true
      window.clearTimeout(pause)
      stopFirst()
      stop()
    }
  }, [])
  return list
}

function useBannerHeight(): void {
  useLayoutEffect(() => {
    const banners = document.querySelector('.top-banners')
    if (!banners || typeof ResizeObserver !== 'function') {
      return
    }
    const { style } = document.documentElement
    const observer = new ResizeObserver(() => style.setProperty('--banners', `${banners.getBoundingClientRect().height}px`))
    observer.observe(banners)
    return () => {
      observer.disconnect()
      style.removeProperty('--banners')
    }
  }, [])
}

type Words = { lead: string; title: string; go?: string; good: boolean }

function wordsOf(view: RoundView): Words {
  switch (view.kind) {
    case 'next': {
      const { stop, left, done } = view
      const { caseName, title } = stop
      return done
        ? { lead: [`✓ 好了，還有 ${left} 件`, caseName].filter(Boolean).join('・'), title, go: '下一件', good: true }
        : { lead: `還有 ${left} 件・下一件${caseName && `：${caseName}`}`, title, go: '先跳過', good: false }
    }
    case 'last':
      return { lead: '最後一件了', title: '處理好這件就完成', good: false }
    case 'urgentDone':
      return { lead: '✓ 先處理的都做完了', title: `不急的還有 ${view.left} 件`, go: '接著看', good: true }
    case 'finished':
      return view.skipped > 0
        ? { lead: '✓ 這一輪看完了', title: `跳過的 ${view.skipped} 件還在首頁`, go: '回首頁', good: true }
        : { lead: '✓ 今天要做的事都做完了', title: '辛苦了', go: '回首頁', good: true }
  }
}

function RoundBar({ round }: { round: TaskRound }) {
  const list = useFreshList(round)
  const [walked, setWalked] = useState<Walked>(() => ({ trips: [openedTrip(round)], here: 0, seen: [0] }))
  const [urgentOnly, setUrgentOnly] = useState(() => startedUrgent(round))
  const location = useLocation()
  const goingBack = useNavigationType() === 'POP'
  const navigate = useNavigate()
  const shownStep = useRef(0)
  const placeIsHere = useRef(false)
  useBannerHeight()

  const arrived = (location.state as { roundStep?: number } | null)?.roundStep
  if (arrived && arrived !== walked.here && walked.trips.some(({ step }) => step === arrived)) {
    setWalked({ ...walked, here: arrived, seen: [...walked.seen, arrived] })
  }

  useLayoutEffect(() => {
    if (shownStep.current === walked.here) {
      return
    }
    shownStep.current = walked.here
    if (!goingBack) {
      if (!placeIsHere.current) {
        window.scrollTo(0, 0)
      }
      window.dispatchEvent(new Event('hashchange'))
    }
  }, [walked.here, goingBack])

  const view = useMemo(() => {
    const { trips, here, seen } = walked
    const passed = new Set(trips.filter(({ step }) => seen.includes(step)).flatMap(({ keys }) => keys))
    return roundView(list, { current: trips.find(({ step }) => step === here)?.keys ?? [], passed, urgentOnly })
  }, [list, walked, urgentOnly])

  function goTo({ to, keys }: RoundStop) {
    const step = Date.now()
    const [page, place = ''] = to.split('#')
    const samePage = page === `${location.pathname}${location.search}`
    placeIsHere.current = samePage && document.getElementById(place) !== null
    setWalked((current) => ({ ...current, trips: [...current.trips, { step, keys }] }))
    void navigate(to, { replace: true, state: { roundStep: step, ...(!samePage && { freshPage: step }) } })
  }

  function go() {
    if (view.kind === 'finished') {
      void navigate('/')
    } else if (view.kind !== 'last') {
      setUrgentOnly(urgentOnly && view.kind === 'next')
      goTo(view.stop)
    }
  }

  const { lead, title, go: action, good } = wordsOf(view)
  const text = (
    <span className="task-round__text">
      <span className="task-round__lead">{lead}</span>
      <strong className="task-round__title">{title}</strong>
    </span>
  )
  return (
    <aside className={`task-round${good ? ' task-round--good' : ''}`} aria-label="今天要做的事">
      <div className="task-round__inner">
        {action ? (
          <button type="button" className="task-round__go" onClick={go}>
            {text}
            <span className="task-round__action">
              {action}
              <span aria-hidden="true"> ›</span>
            </span>
          </button>
        ) : (
          <p className="task-round__go">{text}</p>
        )}
        {view.kind !== 'finished' && (
          <button type="button" className="task-round__stop" onClick={endRound}>
            <span>先到這裡</span>
          </button>
        )}
      </div>
      <span className="visually-hidden" role="status">
        {good ? `${lead}，${title}` : ''}
      </span>
    </aside>
  )
}

export default RoundBar
