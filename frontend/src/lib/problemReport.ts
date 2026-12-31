import type { ProblemReport } from '../api/types.ts'
import { problemReportsPath } from './problemReportsPath.ts'

export type ReportShot = { file: File; preview: string }

let keptPage = ''
let keptNote = ''
let keptShot: ReportShot | null = null

function turnTo(page: string): void {
  if (page !== keptPage) {
    clearKept()
    keptPage = page
  }
}

export function noteKeptFor(page: string): string {
  return page === keptPage ? keptNote : ''
}

export function shotKeptFor(page: string): ReportShot | null {
  return page === keptPage ? keptShot : null
}

export function keepNote(page: string, note: string): void {
  turnTo(page)
  keptNote = note
}

export function keepShot(page: string, file: File | null): ReportShot | null {
  turnTo(page)
  if (keptShot) {
    URL.revokeObjectURL(keptShot.preview)
  }
  keptShot = file && { file, preview: URL.createObjectURL(file) }
  return keptShot
}

export function clearKept(): void {
  if (keptShot) {
    URL.revokeObjectURL(keptShot.preview)
  }
  keptPage = ''
  keptNote = ''
  keptShot = null
}

export function pageNow(): string {
  const { pathname, search, hash } = window.location
  return `${pathname}${search}${hash}`
}

export function screenNow(): string {
  return `${window.innerWidth}x${window.innerHeight}`
}

export function reportMessage({ id, title, page, note, hasPhoto }: Pick<ProblemReport, 'id' | 'title' | 'page' | 'note' | 'hasPhoto'>, origin = window.location.origin): string {
  return [`回報 #${id}：${title}`, note, `${origin}${page}`, hasPhoto && `有附圖：${origin}${problemReportsPath}`].filter(Boolean).join('\n')
}

export function deviceName(device: string): string {
  const known: [RegExp, string][] = [
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Macintosh/, 'Mac'],
    [/Windows/, 'Windows'],
  ]
  return known.find(([pattern]) => pattern.test(device))?.[1] ?? '其他裝置'
}
