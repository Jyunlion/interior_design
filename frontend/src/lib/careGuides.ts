import type { CareGuide, CareGuideInput } from '../api/types.ts'

export type CareGuideDraft = {
  trade: string
  text: string
}

export const maxCareGuideTips = 8
const maxTipLength = 80

export function careGuideDrafts(guides: CareGuide[]): CareGuideDraft[] {
  return guides.map((guide) => ({ trade: guide.trade, text: guide.tips.join('\n') }))
}

function tipLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export function parseCareGuides(drafts: CareGuideDraft[]): { guides: CareGuideInput[] } | { error: string } {
  const guides: CareGuideInput[] = []
  const seen = new Set<string>()
  for (const draft of drafts) {
    const trade = draft.trade.trim()
    const tips = tipLines(draft.text)
    if (!trade && tips.length === 0) {
      continue
    }
    if (!trade) {
      return { error: '保養須知請填工種' }
    }
    if (tips.length === 0) {
      return { error: `「${trade}」至少寫一行保養須知` }
    }
    if (tips.length > maxCareGuideTips) {
      return { error: `「${trade}」的保養須知最多 ${maxCareGuideTips} 行` }
    }
    if (tips.some((tip) => tip.length > maxTipLength)) {
      return { error: `「${trade}」每一行請在 ${maxTipLength} 字以內` }
    }
    if (seen.has(trade)) {
      return { error: `保養須知的「${trade}」重複了` }
    }
    seen.add(trade)
    guides.push({ trade, tips })
  }
  return { guides }
}
