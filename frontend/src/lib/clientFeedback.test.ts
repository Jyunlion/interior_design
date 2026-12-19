import { describe, expect, it } from 'vitest'
import { averageRating, editableUntilText, feedbackRequestMessage, ratingText, stars } from './clientFeedback.ts'

describe('clientFeedback', () => {
  it('formats stars, labels and the average to one decimal', () => {
    expect(stars(4)).toBe('★★★★☆')
    expect(stars(4.6)).toBe('★★★★★')
    expect(ratingText(3)).toBe('3 星・普通')
    expect(averageRating([5, 4, 5])).toBe('4.7')
    expect(averageRating([4])).toBe('4.0')
    expect(averageRating([])).toBe('')
  })

  it('shows the last editable day in Taipei time', () => {
    expect(editableUntilText('2026-12-26T17:00:00Z')).toBe('12/27（日）')
    expect(editableUntilText(null)).toBe('')
  })

  it('asks for feedback and photo consent with the progress link', () => {
    const message = feedbackRequestMessage({ name: '信義區 陳宅', clientName: '王太太' }, 'https://example.test/s/tok')
    expect(message).toContain('「信義區 陳宅」已經完工驗收')
    expect(message).toContain('前後對照照片（不含地址與姓名）')
    expect(message.endsWith('\nhttps://example.test/s/tok')).toBe(true)
  })
})
