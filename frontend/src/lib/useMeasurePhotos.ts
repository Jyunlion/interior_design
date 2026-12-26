import { useContext, useEffect, useEffectEvent, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { photoDimensionsApi } from '../api/photoDimensions.ts'
import { CaseDimensionsContext, mayDraw } from './caseDimensions.ts'
import { takeHandedOver } from './measureHandoff.ts'
import type { WaitingPhoto } from './photoDimensions.ts'
import { useDimensionSession } from './useDimensionSession.ts'

const notOnServerYet = 'new'

export function useMeasurePhotos(target: { id: number; name: string }) {
  const [params] = useSearchParams()
  const { state, key } = useLocation()
  const navigate = useNavigate()
  const ofCase = useContext(CaseDimensionsContext)
  const { session, ...held } = useDimensionSession(target)
  const took = useRef(false)
  const opened = params.get('photo')
  const refused = opened !== null && opened !== notOnServerYet && ofCase.phase !== 'loading' && !mayDraw(ofCase, Number(opened))
  const fromHere = (state as { measurePhoto?: boolean } | null)?.measurePhoto === true

  function pathWith(photo: string | null) {
    const next = new URLSearchParams(params)
    next.delete('photo')
    if (photo) {
      next.set('photo', photo)
    }
    return { search: String(next) }
  }

  const show = (photo: string) => void navigate(pathWith(photo), { state: { measurePhoto: true } })

  function close() {
    if (fromHere || (!took.current && key !== 'default')) {
      void navigate(-1)
    } else {
      void navigate(pathWith(null), { replace: true })
    }
  }

  const settle = useEffectEvent(() => {
    if (!opened) {
      held.close()
      took.current = false
    } else if (opened === notOnServerYet) {
      const handed = takeHandedOver(target.id)
      if (handed) {
        took.current = true
        held.openTaken(handed)
      } else if (!held.holding()) {
        void navigate(pathWith(null), { replace: true })
      }
    } else if (ofCase.phase === 'ready' && !refused && session?.photoId !== Number(opened)) {
      const photoId = Number(opened)
      const before = ofCase.photos.find((photo) => photo.photoId === photoId)
      held.openPhoto(photoId, { space: before?.space || (params.get('space') ?? ''), lines: before?.lines ?? [] }, before?.measurePhoto ?? false)
    }
  })

  useEffect(() => settle(), [opened, ofCase.phase])

  return {
    photos: ofCase.photos,
    waiting: ofCase.waiting,
    reload: ofCase.reload,
    problem: !refused ? '' : ofCase.phase === 'failed' ? '照片的尺寸沒載入，連上網路再打開一次' : '這張照片是別人傳來的，不能標尺寸',
    session: opened ? session : null,
    add: async (file: File, space: string) => {
      await held.openFile(file, space)
      show(notOnServerYet)
    },
    open: (photoId: number) => show(String(photoId)),
    openWaiting: async (photo: WaitingPhoto) => {
      if (await held.openWaiting(photo)) {
        show(notOnServerYet)
      }
    },
    taken: () => {
      took.current = true
    },
    remove: async () => {
      if (session?.photoId !== undefined) {
        await photoDimensionsApi.remove(session.photoId)
      }
      await held.drop()
      ofCase.reload()
      close()
    },
    close,
  }
}

export type MeasurePhotos = ReturnType<typeof useMeasurePhotos>
