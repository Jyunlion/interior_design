import { useEffect, useState } from 'react'
import { planImageUrl, plansApi } from '../api/plans.ts'
import type { CaseDocument } from '../api/types.ts'
import { documentFileUrl } from '../api/fileUrls.ts'

export type Picture = { image: Blob; page: number; pages: number }

const triedKey = (documentId: number) => `drawing-tried-${documentId}`

export function triedBefore(documentId: number): boolean {
  return sessionStorage.getItem(triedKey(documentId)) !== null
}

let lastTurn: Promise<unknown> = Promise.resolve()

function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const turn = lastTurn.then(work, work)
  lastTurn = turn.catch(() => undefined)
  return turn
}

async function drawPage(documentId: number, page: number): Promise<Picture> {
  const { openPdf, pageImage } = await import('./pdfPage.ts')
  sessionStorage.setItem(triedKey(documentId), '1')
  const file = await openPdf(documentFileUrl(documentId)).catch((failure: unknown) => {
    if (failure instanceof TypeError) {
      sessionStorage.removeItem(triedKey(documentId))
    }
    throw failure
  })
  try {
    const shown = Math.min(Math.max(page, 1), file.numPages)
    const image = await pageImage(file, shown)
    sessionStorage.removeItem(triedKey(documentId))
    return { image, page: shown, pages: file.numPages }
  } finally {
    await file.loadingTask.destroy()
  }
}

type Drawing = Pick<CaseDocument, 'id' | 'caseId' | 'groupId'>

const savePicture = ({ id }: Drawing, { image, page, pages }: Picture) => plansApi.saveImage(id, image, page, { pages, onlyMissing: true })

export function fillPicture(drawing: Drawing, stillWanted: () => boolean): Promise<string> {
  return oneAtATime(async () => {
    if (!stillWanted() || triedBefore(drawing.id)) {
      return ''
    }
    const { image, page } = await plansApi.plan(drawing.caseId, drawing.groupId)
    return image || (await savePicture(drawing, await drawPage(drawing.id, page || 1))).image
  })
}

type Shown = { key: string; src: string; page: number; pages: number; failed: boolean }

const nothingShown: Shown = { key: '', src: '', page: 0, pages: 0, failed: false }

export type SheetPicture = { src: string; page: number; pages: number; failed: boolean; retry: () => void }

export function useSheetPicture(drawing: CaseDocument | undefined, wantedPage?: number): SheetPicture {
  const [shown, setShown] = useState(nothingShown)
  const [attempt, setAttempt] = useState(0)
  const { id = 0, caseId = 0, groupId = 0, latest = false, preview = '' } = drawing ?? {}
  const savedPage = drawing?.page || 1
  const saved = preview && (!wantedPage || wantedPage === savedPage) ? planImageUrl(id, preview) : ''
  const key = id && !saved ? `${id}-${wantedPage ?? ''}-${attempt}` : ''
  const savesPicture = latest && !preview && !wantedPage

  useEffect(() => {
    if (!key) {
      return undefined
    }
    let active = true
    let src = ''
    const show = (next: Omit<Shown, 'key'>) => active && setShown({ ...next, key })
    const draw = async () => {
      if (!active) {
        return
      }
      if (triedBefore(id) && attempt === 0) {
        show({ ...nothingShown, failed: true })
        return
      }
      const page = wantedPage ?? ((savesPicture && (await plansApi.plan(caseId, groupId)).page) || 1)
      const picture = await drawPage(id, page)
      if (active) {
        src = URL.createObjectURL(picture.image)
        show({ src, page: picture.page, pages: picture.pages, failed: false })
      }
      if (savesPicture) {
        await savePicture({ id, caseId, groupId }, picture).catch(() => undefined)
      }
    }
    oneAtATime(draw).catch(() => show({ ...nothingShown, failed: true }))
    return () => {
      active = false
      URL.revokeObjectURL(src)
    }
  }, [key, id, caseId, groupId, savesPicture, wantedPage, attempt])

  const current = shown.key === key ? shown : nothingShown
  return {
    src: saved || current.src,
    page: saved ? savedPage : current.page || wantedPage || savedPage,
    pages: Math.max(current.pages, drawing?.pages ?? 0),
    failed: !saved && current.failed,
    retry: () => setAttempt((tries) => tries + 1),
  }
}
