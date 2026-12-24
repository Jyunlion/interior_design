export const spacesPath = (caseId: number) => `/cases/${caseId}/spaces`

export const spacePath = (caseId: number, name: string) => `${spacesPath(caseId)}/${encodeURIComponent(name)}`

export function fromSpace(path: string, name: string): string {
  const [address, anchor] = path.split('#')
  return `${address}${address.includes('?') ? '&' : '?'}space=${encodeURIComponent(name)}${anchor ? `#${anchor}` : ''}`
}

export function spaceBackPath(params: URLSearchParams, caseId: number): string | null {
  const name = params.get('space')
  return name ? spacePath(caseId, name) : null
}

export function addPath(caseId: number, space: string, part: 'material' | 'photo'): string {
  return fromSpace(part === 'photo' ? `/cases/${caseId}/spots/new` : `/cases/${caseId}?tab=selections&add=${encodeURIComponent(space)}`, space)
}
