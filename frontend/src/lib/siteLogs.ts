const prefix = 'site-log-'

export function siteLogAnchor(logId: number): string {
  return `${prefix}${logId}`
}

export function isSiteLogHash(hash: string): boolean {
  return hash.startsWith(`#${prefix}`)
}
