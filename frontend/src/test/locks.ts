type Held = (lock: object | null) => unknown

export function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>()
  return {
    async request(name: string, optionsOrHeld: { ifAvailable?: boolean } | Held, maybeHeld?: Held) {
      const held = (maybeHeld ?? optionsOrHeld) as Held
      const waiting = tails.get(name)
      if (waiting && maybeHeld && (optionsOrHeld as { ifAvailable?: boolean }).ifAvailable) {
        return held(null)
      }
      const run = (waiting ?? Promise.resolve()).then(() => held({ name }))
      const tail = run.catch(() => undefined)
      tails.set(name, tail)
      void tail.then(() => tails.get(name) === tail && tails.delete(name))
      return run
    },
  }
}

export function stubLocks(): () => void {
  Object.defineProperty(navigator, 'locks', { configurable: true, value: fakeLocks() })
  return () => Reflect.deleteProperty(navigator, 'locks')
}
