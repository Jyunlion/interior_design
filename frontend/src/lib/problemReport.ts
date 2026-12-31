import type { ProblemReport } from '../api/types.ts'
import { problemReportsPath } from './problemReportsPath.ts'

export type KeptReport = { page: string; note: string; photo: File | null; preview: string }

let kept: KeptReport = { page: '', note: '', photo: null, preview: '' }

export function keptReport(page: string): KeptReport {
  return kept.page === page ? kept : { page, note: '', photo: null, preview: '' }
}

export function withPhoto(report: KeptReport, photo: File | null): KeptReport {
  if (report.preview) {
    URL.revokeObjectURL(report.preview)
  }
  return { ...report, photo, preview: photo ? URL.createObjectURL(photo) : '' }
}

export function keepReport(report: KeptReport): void {
  kept = report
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
