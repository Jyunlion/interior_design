import { describe, expect, it } from 'vitest'
import { drawing } from '../test/drawings.ts'
import { groupDocuments } from './documents.ts'
import { categoryOfFile, pickedFiles, renamed, sameDrawing } from './fileMatches.ts'

const groups = groupDocuments([drawing(1, '平面配置圖'), drawing(2, '3D 客廳'), drawing(3, 'A-01 立面圖'), drawing(4, '2樓平面圖')])
const match = (name: string) => sameDrawing(name, groups)?.id

describe('sameDrawing', () => {
  it.each(['平面配置圖.pdf', '平面配置圖_v2.pdf', '平面配置圖 第3版.pdf', '20261220_平面配置圖(最新).pdf', '平面配置圖-1141220.pdf', '01 平面配置圖.pdf', 'A-02_平面配置圖.pdf'])('finds the drawing behind %s', (name) => {
    expect(match(name)).toBe(1)
  })

  it('keeps names apart that only look alike', () => {
    expect(match('平面圖.pdf')).toBeUndefined()
    expect(match('3樓平面圖.pdf')).toBeUndefined()
    expect(match('A-02 立面圖.pdf')).toBeUndefined()
    expect(match('v2.pdf')).toBeUndefined()
    expect(match('客廳.pdf')).toBeUndefined()
    expect(match('A-01 立面圖.pdf')).toBe(3)
    expect(match('3D客廳v2.jpg')).toBe(2)
  })
})

describe('pickedFiles', () => {
  it('offers the next version to the first match only, and guesses contracts from the name', () => {
    const picked = pickedFiles(['平面配置圖 v2.pdf', '平面配置圖 v3.pdf', '工程合約.pdf'].map((name) => new File([''], name)), groups, [])
    expect(picked.map(({ title, category, revises }) => [title, category, revises])).toEqual([
      ['平面配置圖 v2', 'drawing', true],
      ['平面配置圖 v3', 'drawing', false],
      ['工程合約', 'contract', false],
    ])
    expect(categoryOfFile('冷氣報價單.pdf')).toBe('other')
  })

  it('guesses the trades from the name until the designer picks them', () => {
    const [file] = pickedFiles([new File([''], 'IMG_0412.pdf')], groups, [])
    expect(file.tags.picked).toEqual([])
    expect(renamed(file, '插座配置圖', groups, []).tags?.picked).toEqual(['水電'])
    expect(renamed({ ...file, tagged: true }, '插座配置圖', groups, []).tags?.picked).toEqual([])
  })
})
