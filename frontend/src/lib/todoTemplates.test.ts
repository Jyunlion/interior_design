import { describe, expect, it } from 'vitest'
import { missingTitles, todoTemplates } from './todoTemplates.ts'

describe('todo templates', () => {
  it('skips titles the case already has', () => {
    const [beforeStart] = todoTemplates
    const missing = missingTitles(beforeStart, [' 張貼施工公告、告知左右鄰居', '其他'])
    expect(missing).toHaveLength(beforeStart.titles.length - 1)
    expect(missing).not.toContain('張貼施工公告、告知左右鄰居')
  })
})
