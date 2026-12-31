import type { ProblemReport } from '../api/types.ts'
import { problemReportsPath } from './problemReportsPath.ts'

type Kept = { page: string; note: string; photo: File | null }

const nothing: Kept = { page: '', note: '', photo: null }

let kept = nothing

export function keptReport(page: string): Kept {
  return kept.page === page ? kept : { ...nothing, page }
}

export function keepReport(page: string, change: Partial<Omit<Kept, 'page'>>): void {
  kept = { ...keptReport(page), ...change }
}

export function clearKeptReport(): void {
  kept = nothing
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
