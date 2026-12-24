import { ApiError, forgetSharedRequests } from '../api/request.ts'
import { hasUnsaved, heldFromLeaving } from '../lib/leaving.ts'
import { networkErrorMessage } from '../lib/network.ts'
import { kept, leaveKept } from './keptData.ts'
import { withoutCosts } from './rules.ts'

export const outdatedMessage = '資料有更新，先按上面的「更新」再存'

const checkDelays = [0, 5000, 15_000, 30_000, 60_000]
const idleCheckMs = 1500
const heightHeldMs = 4000

async function freshAnswer(path: string): Promise<string | null> {
  const response = await fetch(`/api${path}`, { credentials: 'same-origin' }).catch(() => null)
  if (response?.ok) {
    return withoutCosts(await response.text())
  }
  if (response && response.status < 500) {
    return ''
  }
  throw new ApiError(0, 'network', networkErrorMessage)
}

async function sameAsKept(): Promise<boolean> {
  for (const [path, { data }] of kept.answers) {
    if ((await freshAnswer(path)) !== JSON.stringify(data)) {
      return false
    }
  }
  return true
}

kept.check = async () => {
  if (!(await sameAsKept())) {
    throw new ApiError(412, 'outdated', outdatedMessage)
  }
  leaveKept()
}

function busy(): boolean {
  return document.querySelector('.sheet, [role="dialog"]') !== null || document.activeElement?.matches('input, textarea, select, [contenteditable]') === true || hasUnsaved()
}

function visitInPlace() {
  const { style } = document.body
  style.minHeight = `${document.body.scrollHeight}px`
  setTimeout(() => {
    style.minHeight = ''
  }, heightHeldMs)
  forgetSharedRequests()
  kept.visit++
  leaveKept()
}

export function updatePage(): void {
  const { pathname, search } = window.location
  if (!heldFromLeaving({ pathname, search }, { pathname: '', search: '' }, visitInPlace)) {
    visitInPlace()
  }
}

export function watchUntilCurrent(): () => void {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const again = (task: () => void, ms: number) => {
    if (!stopped) {
      timer = setTimeout(task, ms)
    }
  }
  const updateWhenIdle = () => {
    if (busy()) {
      again(updateWhenIdle, idleCheckMs)
    } else {
      visitInPlace()
    }
  }
  const check = async (tries: number) => {
    try {
      if ((await sameAsKept()) && !kept.missed) {
        leaveKept()
      } else if (!stopped) {
        updateWhenIdle()
      }
    } catch {
      again(() => void check(tries + 1), checkDelays[Math.min(tries + 1, checkDelays.length - 1)])
    }
  }
  again(() => void check(0), checkDelays[0])
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
