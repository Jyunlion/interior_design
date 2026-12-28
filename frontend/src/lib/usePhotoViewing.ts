import { useLocation, useNavigate } from 'react-router'

function viewedIn(state: unknown, group: string): number {
  const { viewedPhoto: viewed, viewedGroup = '' } = typeof state === 'object' && state !== null ? (state as Record<string, unknown>) : {}
  return typeof viewed === 'number' && viewedGroup === group ? viewed : 0
}

export function usePhotoViewing(group = '') {
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  return {
    viewed: viewedIn(state, group),
    open: (itemId: number) => void navigate({ pathname, search, hash }, { state: { ...(state as object | null), viewedPhoto: itemId, ...(group && { viewedGroup: group }) } }),
    close: () => void navigate(-1),
  }
}
