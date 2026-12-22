import type { CrewFinishedVisit, CrewNeed } from '../api/types.ts'
import { contentSectionNames } from './crewSections.ts'

type NeedSection = NonNullable<CrewNeed['sections']>[number]

const sectionNames: Record<NeedSection, string> = { ...contentSectionNames, note: '交代事項', drawings: '圖面' }

const needTexts: Record<CrewNeed['kind'], (need: CrewNeed) => string> = {
  rework: () => '設計師請您補做',
  leftover: ({ count = 0 }) => `還有 ${count} 項沒做完`,
  punch: ({ count = 0 }) => `${count} 項缺失要改善`,
  photos: ({ count = 0 }) => `還缺 ${count} 項封板前照片`,
  content: ({ sections = [] }) => `設計師改了${sections.map((section) => sectionNames[section]).join('、')}`,
  returned: ({ count = 0 }) => `${count} 筆請款被退回`,
  claim: () => '',
}

export function crewNeedsText(needs: CrewNeed[]): string {
  return needs
    .map((need) => needTexts[need.kind](need))
    .filter(Boolean)
    .join('；')
}

export type FinishedGroups = { toFinish: CrewFinishedVisit[]; toClaim: CrewFinishedVisit[]; settled: CrewFinishedVisit[] }

export function groupFinished(visits: CrewFinishedVisit[]): FinishedGroups {
  const groups: FinishedGroups = { toFinish: [], toClaim: [], settled: [] }
  for (const visit of visits) {
    const needs = visit.needs ?? []
    if (needs.some(({ kind }) => kind !== 'claim')) {
      groups.toFinish.push(visit)
    } else {
      groups[needs.length > 0 ? 'toClaim' : 'settled'].push(visit)
    }
  }
  return groups
}
