import type { CaseDocument, DocumentCategory } from '../api/types.ts'
import { guessDrawingTrades, revisionTradesOf, tagsFrom, type TradeTags } from './drawingTrades.ts'
import { titleFromFileName, type DocumentGroup } from './documents.ts'

const versionTail = /(?:第?\d+版|ver\d+|v\d+|rev\d+|20\d{6}|1\d{6}|最新版?|最終版?|修正版?|修改版?|定稿|副本|final|new|copy)$/i
const dateHead = /^(?:20\d{6}|1\d{6})(?=\D)/
const sheetNumberHead = /^\s*(?:[a-z]{1,2}[-_ ]?)?\d{1,3}(?=[\s_\-.、)）])/i
const separators = /[\s_\-－—.,()（）[\]【】、]+/g

export function drawingNameKey(name: string): string {
  let key = name.normalize('NFKC').replace(separators, '').toLowerCase().replace(dateHead, '')
  while (versionTail.test(key) && key.replace(versionTail, '') !== '') {
    key = key.replace(versionTail, '')
  }
  return key
}

export function sameDrawing(fileName: string, groups: DocumentGroup[]): CaseDocument | undefined {
  const name = titleFromFileName(fileName)
  const withTitle = (key: string) => (key ? groups.find(({ latest }) => drawingNameKey(latest.title) === key)?.latest : undefined)
  return withTitle(drawingNameKey(name)) ?? withTitle(drawingNameKey(name.replace(sheetNumberHead, '')))
}

export function categoryOfFile(fileName: string): DocumentCategory {
  if (/合約|契約|委託書/.test(fileName)) {
    return 'contract'
  }
  return /報價|估價|發票|收據|說明書|保固/.test(fileName) ? 'other' : 'drawing'
}

export type PickedFile = { key: string; file: File; title: string; category: DocumentCategory; known?: CaseDocument; revises: boolean; skipped: boolean; note: string; unsure?: boolean; tags: TradeTags; tagged?: boolean }

export function renamed({ tagged, tags }: PickedFile, title: string, groups: DocumentGroup[], scheduled: string[]): Partial<PickedFile> {
  const known = groups.find(({ latest }) => title.trim() !== '' && drawingNameKey(latest.title) === drawingNameKey(title))?.latest
  return { title, known, revises: false, unsure: known !== undefined, tags: tagged ? tags : tagsFrom(guessDrawingTrades(title, scheduled)) }
}

export function chosenVersion({ title, known }: PickedFile, revises: boolean, scheduled: string[]): Partial<PickedFile> {
  return { revises, unsure: false, tagged: false, tags: tagsFrom(revises && known ? revisionTradesOf(known) : guessDrawingTrades(title, scheduled)) }
}

export const nameTaken = ({ known }: PickedFile) => `已經有「${known?.title}」，請先選存成新版還是新的一張`

export function pickedFiles(files: File[], groups: DocumentGroup[], scheduled: string[]): PickedFile[] {
  const taken = new Set<number>()
  return files.map((file, index) => {
    const found = sameDrawing(file.name, groups)
    const known = found && !taken.has(found.groupId) ? found : undefined
    if (known) {
      taken.add(known.groupId)
    }
    const title = titleFromFileName(file.name)
    const tags = tagsFrom(known ? revisionTradesOf(known) : guessDrawingTrades(title, scheduled))
    return { key: `${index}-${file.name}`, file, tags, title, category: categoryOfFile(file.name), known, revises: known !== undefined, skipped: false, note: '' }
  })
}
