import { useLocation, useNavigate } from 'react-router'

function viewedIn(state: unknown): number {
  const viewed = typeof state === 'object' && state !== null ? (state as Record<string, unknown>).viewedPhoto : undefined
  return typeof viewed === 'number' ? viewed : 0
}

export function usePhotoViewing() {
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  return {
    viewed: viewedIn(state),
    open: (itemId: number) => void navigate({ pathname, search, hash }, { state: { ...(state as object | null), viewedPhoto: itemId } }),
    close: () => void navigate(-1),
  }
}
