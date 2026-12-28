import type { UnseenCrewChange } from '../api/types.ts'

export type CrewContentSection = UnseenCrewChange['sections'][number]

export const contentSectionNames: Record<CrewContentSection, string> = { standards: '施工要求', note: '設計師交代', outlets: '開關插座', lights: '燈具', doors: '室內門', aircons: '冷氣', cabinets: '櫃體', pins: '圖上位置' }
