import { describe, expect, it } from 'vitest'
import type { PortfolioConsent } from '../api/types.ts'
import { portfolioShare, portfolioSource, portfolioWork } from '../test/portfolio.ts'
import { comparedPhotos, consentText, earlierPhotos, openingPhoto, portfolioMessage, seenText, sentText, workBoard, workFacts, workStatus } from './portfolio.ts'
import { countPhotos, coverOf, draftFromCase, draftFromWork, draftPhoto, draftProblem, emptyWork, fromCase, maxWorkPhotos, moved, pairChoices, photoKey, previewOf, titleIdea, withoutPair, withPair, workInput } from './portfolioDraft.ts'

describe('作品的狀態', () => {
  it.each<[PortfolioConsent, string]>([
    [{ state: 'unknown' }, '還沒有業主同意公開的紀錄'],
    [{ state: 'agreed', by: '王小姐', on: '2026-12-01', how: 'line' }, '王小姐同意公開（2026/12/1，LINE）'],
    [{ state: 'agreed', by: '', on: '2026-12-01', how: 'feedback' }, '業主同意公開（2026/12/1，業主回饋）'],
    [{ state: 'declined', on: '2026-12-01' }, '2026/12/1 業主不同意公開'],
    [{ state: 'withdrawn', on: '2026-12-05' }, '2026/12/5 業主收回同意'],
  ])('同意紀錄 %j', (consent, text) => {
    expect(consentText(consent)).toBe(text)
  })

  it('說出作品有沒有公開和為什麼', () => {
    expect(workStatus(portfolioWork(1)).text).toBe('公開中')
    expect(workStatus(portfolioWork(1, { visible: false, published: false })).text).toBe('草稿')
    expect(workStatus(portfolioWork(1, { visible: false, consent: { state: 'withdrawn' } })).text).toBe('業主不同意')
    expect(workStatus(portfolioWork(1, { visible: false, consent: { state: 'unknown' } })).text).toBe('已下架')
  })

  it('坪數、風格和地區只列有填的', () => {
    expect(workFacts({ areaPing: 28, styles: ['nordic'], district: '台北市信義區' })).toEqual(['28 坪', '北歐', '台北市信義區'])
    expect(workFacts({ styles: [] })).toEqual([])
  })

  it('連結看過幾次', () => {
    expect(seenText({ openCount: 0, lastOpenedAt: null })).toBe('還沒打開')
    expect(seenText({ openCount: 2, lastOpenedAt: '2026-12-10T02:00:00Z' })).toMatch(/^看過 2 次，/)
  })

  it('等新客填需求時，訊息才提到填需求', () => {
    expect(portfolioMessage('張小姐', true)).toContain('張小姐您好')
    expect(portfolioMessage('張小姐', true)).toContain('填您家的需求')
    expect(portfolioMessage('', false)).not.toContain('需求')
  })

  it('再傳一次時換一句話，並說得出上次什麼時候傳的', () => {
    expect(portfolioMessage('張小姐', false, true)).toMatch(/^張小姐您好，再傳一次我們的作品集/)
    expect(sentText({ openCount: 0, lastOpenedAt: null, updatedAt: '2026-12-10T02:00:00Z' })).toBe('作品集 12/10 傳過，還沒打開')
    expect(sentText({ openCount: 2, lastOpenedAt: '2026-12-11T02:00:00Z', updatedAt: '2026-12-10T02:00:00Z' })).toBe('作品集看過 2 次，12/11 10:00')
  })
})

describe('公開頁的排列', () => {
  const [work] = portfolioShare().works

  it('有施工前的照片做對照，其他照片照空間分組，沒有空間的放最後', () => {
    expect(comparedPhotos(work)).toEqual([{ photoId: 11, beforePhotoId: 12, space: '客廳' }])
    const board = workBoard({ ...work, items: [{ photoId: 1, space: '' }, { photoId: 2, space: '主臥' }, { photoId: 3, space: '客廳' }, { photoId: 4, space: '主臥' }] })
    expect(board.sections.map(({ name, items }) => [name, items.map(({ photoId }) => photoId)])).toEqual([['主臥', [2, 4]], ['客廳', [3]], ['', [1]]])
  })

  it('沒有配對的施工前照片不混進空間，也不當開場', () => {
    const items = [{ photoId: 5, space: '客廳', isBefore: true }, { photoId: 6, space: '客廳' }, { photoId: 7, space: '', isBefore: true }]
    const mixed = { ...work, coverPhotoId: 6, items }
    expect(workBoard(mixed).sections.map(({ items: shown }) => shown.map(({ photoId }) => photoId))).toEqual([[6]])
    expect(earlierPhotos(mixed).map(({ label }) => label)).toEqual(['客廳 施工前', '施工前'])
    expect(openingPhoto(mixed)).toBe(6)
  })

  it('第一個作品在目錄裡換一張照片，不重複封面', () => {
    expect(openingPhoto(work)).toBe(13)
    expect(openingPhoto({ ...work, items: [{ photoId: 11 }] })).toBe(11)
  })
})

describe('作品草稿', () => {
  it('從案件帶入選好的照片、坪數和地區，名稱留白', () => {
    const draft = draftFromCase(portfolioSource())
    expect(draft).toMatchObject({ title: '', areaPing: '28', district: '台北市信義區' })
    expect(countPhotos(draft.photos)).toBe(3)
    expect(coverOf(draft)?.photo.casePhotoId).toBe(102)
  })

  it('送出時只有一張封面，指定的封面被拿掉就用第一張', () => {
    const draft = { ...draftFromCase(portfolioSource()), title: ' 有光的家 ' }
    const second = { ...draft, cover: photoKey(draft.photos[1]) }
    expect(workInput(second)).toMatchObject({ title: '有光的家', areaPing: 28 })
    expect(workInput(second).items.map(({ cover }) => cover)).toEqual([false, true])
    expect(workInput({ ...second, photos: second.photos.slice(0, 1) }).items.map(({ cover }) => cover)).toEqual([true])
  })

  it('存過的作品再打開，照片用作品自己的副本', () => {
    const draft = draftFromWork(portfolioWork(1))
    expect(draft.photos[0]).toMatchObject({ photo: { id: 10, casePhotoId: 0, inspirationId: 0 }, casePhotoIds: [100], space: '客廳' })
  })

  it('說出還缺什麼', () => {
    const draft = draftFromCase(portfolioSource())
    expect(draftProblem(emptyWork)).toBe('請至少放一張照片')
    expect(draftProblem(draft)).toBe('請先寫作品名稱')
    expect(draftProblem({ ...draft, title: '家', areaPing: '很大' })).toBe('坪數請填數字，例如 28')
    expect(draftProblem({ ...draft, title: '家', areaPing: '' })).toBe('')
    expect(draftProblem({ ...draft, title: '家', photos: Array.from({ length: maxWorkPhotos + 2 }, (_, index) => draftPhoto(fromCase(index + 1))) })).toContain('請拿掉 2 張')
  })

  it('施工前的照片不當封面，全部都是施工前就不能存', () => {
    const [before, after] = [1, 2].map((id) => draftPhoto(fromCase(id)))
    const draft = { ...emptyWork, title: '家', photos: [{ ...before, isBefore: true }, after], cover: photoKey(before) }
    expect(workInput(draft).items.map(({ cover, isBefore }) => [cover, isBefore])).toEqual([[false, true], [true, false]])
    expect(draftProblem({ ...draft, photos: draft.photos.slice(0, 1) })).toBe('請至少放一張完工照')
  })

  it('配成對照再拆開，兩張照片都還在', () => {
    const before = draftPhoto(fromCase(1), { isBefore: true, space: '客廳' })
    const [kitchen, living] = [draftPhoto(fromCase(2), { space: '廚房' }), draftPhoto(fromCase(3), { space: '客廳' })]
    const photos = [before, kitchen, living]
    expect(pairChoices(photos, before)).toEqual([living, kitchen])
    const paired = withPair(photos, before, living)
    expect(paired).toHaveLength(2)
    expect(paired[1]).toMatchObject({ photo: { casePhotoId: 3 }, before: { casePhotoId: 1 }, casePhotoIds: [3, 1] })
    expect(pairChoices(paired, paired[1])).toEqual([])
    expect(withoutPair(paired, paired[1])).toEqual([kitchen, living, before])
  })

  it('名稱的建議只用行政區和坪數', () => {
    expect(titleIdea({ areaPing: '28', district: '台北市信義區' })).toBe('信義區 28 坪')
    expect(titleIdea({ areaPing: '', district: '竹北市' })).toBe('竹北市')
    expect(titleIdea({ areaPing: '', district: '' })).toBe('')
  })

  it('照片往前往後，到頭就不動', () => {
    const photos = [1, 2, 3].map((id) => draftPhoto(fromCase(id)))
    expect(moved(photos, 0, 1).map(({ photo }) => photo.casePhotoId)).toEqual([2, 1, 3])
    expect(moved(photos, 0, -1)).toBe(photos)
  })

  it('看成品用同一份資料，每張照片對到原本的網址', () => {
    const { work, photoSrc } = previewOf(draftFromCase(portfolioSource()))
    expect(photoSrc(work.coverPhotoId)).toBe('/api/photos/102')
    expect(photoSrc(work.items[0].beforePhotoId ?? 0)).toBe('/api/photos/101')
  })
})
