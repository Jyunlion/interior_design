type CpuTime = { user: number; system: number }

const { process } = globalThis as unknown as { process: { cpuUsage: (since?: CpuTime) => CpuTime } }

export function cpuMs(work: () => unknown): number {
  const before = process.cpuUsage()
  work()
  const { user, system } = process.cpuUsage(before)
  return (user + system) / 1000
}
