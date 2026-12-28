import { describe, expect, it } from 'vitest'
import { clientPhotoCaption } from './progressPhotos.ts'
import { meetingChanges } from './meetingChanges.ts'
import { chapters, proposalSlides } from './proposalSlides.ts'
import { choiceText, shownOptionName } from './proposals.ts'

const nothing = { needs: [], outlets: [], cabinets: [], lights: [], doors: [], aircons: [], sizes: [] }

describe('a scheme the designer never named', () => {
  it('is named only when there was something to choose from', () => {
    expect([shownOptionName('方案 A', true), shownOptionName('方案 A', false), shownOptionName('方案 A 淺色', true)]).toEqual(['', '方案 A', '方案 A 淺色'])
    expect([choiceText('方案 A', true), choiceText('方案 A', false), choiceText('純白', true)]).toEqual(['同意照這個方向', '選了「方案 A」', '選了「純白」'])
  })

  it('reads naturally on the cover, in the minutes and while presenting', () => {
    expect(clientPhotoCaption({ id: 1, source: 'scheme', label: '' })).toBe('您選的設計')
    expect(meetingChanges({ startedAt: '', before: nothing, after: nothing, proposals: [{ title: '設計提案', option: '' }] })).toEqual(['設計提案：設計提案當面同意照這個方向'])
    const option = { id: 1, name: '方案 A', description: '', chosen: false, sections: [{ id: 2, name: '客廳', description: '木質調', colors: [], items: [] }] }
    const proposal = { title: '設計提案', options: [option] }
    expect(chapters(proposalSlides(proposal), proposal).map(({ label }) => label)).toEqual(['封面', '客廳', '決定方向'])
  })
})
