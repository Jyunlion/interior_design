const idleFallbackMs = 2000
const quietForMs = 400
const drawnWithinMs = 200
const quietLimitMs = 10_000

const underway = new Set<Promise<unknown>>()

export function pageWork<T>(work: Promise<T>): Promise<T> {
  underway.add(work)
  const finish = () => underway.delete(work)
  work.then(finish, finish)
  return work
}

export function forgetPageWork(): void {
  underway.clear()
}

export function whenIdle(task: () => void, fallbackMs = idleFallbackMs): () => void {
  const { requestIdleCallback, cancelIdleCallback } = window
  if (typeof requestIdleCallback === 'function' && typeof cancelIdleCallback === 'function') {
    const handle = requestIdleCallback(task)
    return () => cancelIdleCallback(handle)
  }
  const timer = window.setTimeout(task, fallbackMs)
  return () => window.clearTimeout(timer)
}

const betweenTasksMs = 50

export async function oneAtATime(tasks: (() => Promise<unknown>)[]): Promise<void> {
  for (const task of tasks) {
    await new Promise<void>((resume) => whenIdle(resume, betweenTasksMs))
    await task()
  }
}

export function whenPageReady(task: () => void): () => void {
  let stopIdle = () => {}
  let pause: number | undefined
  let over = false
  const stop = () => {
    over = true
    window.clearTimeout(limit)
    window.clearTimeout(pause)
    stopIdle()
  }
  const run = () => {
    stop()
    task()
  }
  const wait = async () => {
    await Promise.allSettled(underway)
    if (!over) {
      pause = window.setTimeout(() => {
        stopIdle = whenIdle(() => (underway.size > 0 ? void wait() : run()), drawnWithinMs)
      }, quietForMs)
    }
  }
  const limit = window.setTimeout(run, quietLimitMs)
  void wait()
  return stop
}
