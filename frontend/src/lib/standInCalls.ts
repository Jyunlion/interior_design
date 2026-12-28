const keyOf = (visitId: number) => `standInCalls:${visitId}`

export function calledCrews(visitId: number): number[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(keyOf(visitId)) ?? '[]')
    return Array.isArray(stored) ? stored.filter((id) => typeof id === 'number') : []
  } catch {
    return []
  }
}

export function rememberCall(visitId: number, contactId: number): number[] {
  const calls = [...calledCrews(visitId).filter((id) => id !== contactId), contactId]
  try {
    sessionStorage.setItem(keyOf(visitId), JSON.stringify(calls))
  } catch {
    return calls
  }
  return calls
}
