import { beforeEach, describe, expect, it } from 'vitest'
import type { CaseSpaces, Material, ProposalItem, ProposalOption, SpaceChoice, SpaceSheet } from '../api/types.ts'
import { hasBoardPieces } from './boardPieces.ts'
import { boardContent, boardFileName, canMove, caseSource, firstChoices, isFull, keepChoices, leaveOut, librarySource, moved, pieceWords, putBack, savedChoices, schemeSource, shownBoard, spaceSource } from './materialBoard.ts'

const item = (photoId: number, title = '', spec = '', given: Partial<ProposalItem> = {}): ProposalItem => ({ id: photoId, photoId, title, spec, reaction: '', ...given })

const choice = (id: number, given: Partial<SpaceChoice> = {}): SpaceChoice => ({ id, location: '主臥', item: '地板', spec: `橡木 ${id}`, trade: '', options: 1, status: 'confirmed', photoIds: [100 + id], ...given })

function sheet(name: string, items: ProposalItem[], given: Partial<SpaceSheet> = {}): SpaceSheet {
  const board = { proposalId: 1, title: '提案', option: '木質', decided: true, name, description: '', colors: [{ name: '霧灰綠', hex: '#8D9D8F' }], items }
  return { name, kind: 'room', names: [name], rooms: [], boards: [board], needs: [], surfaces: [], choices: [], cabinets: [], lights: [], doors: [], aircons: [], outlets: [], items: [], quoteLines: [], subtotal: 0, punches: [], spots: [], sitePhotos: [], ...given }
}

const found = (spaces: SpaceSheet[], choices: SpaceChoice[] = []): CaseSpaces => ({ caseName: '大安路 陳宅', clientName: '陳小姐', archived: false, quote: null, choices, spaces })

const keysOf = (source: ReturnType<typeof caseSource>) => {
  const { lead, pieces } = shownBoard(source, firstChoices(source))
  return [lead?.key, ...pieces.map(({ key }) => key)]
}

beforeEach(() => localStorage.clear())

describe('what goes on a board', () => {
  it('starts one space from its scheme photo, then what is settled there', () => {
    const bedroom = sheet('主臥', [item(1), item(2, '亞麻窗簾布', '米灰'), item(3, '', '', { reaction: 'dislike' })], { choices: [1, 2, 3] })
    const source = spaceSource(7, found([bedroom], [choice(1), choice(2, { status: 'waiting' }), choice(3, { status: 'rejected' }), choice(4, { location: '客廳' })]), bedroom)
    expect(keysOf(source)).toEqual(['photo-1', 'photo-101', 'photo-2'])
    expect(shownBoard(source, firstChoices(source)).restPieces.map(({ key }) => key)).toEqual(['photo-102', 'photo-3'])
    expect(source.pieces.every(({ place }) => place === '')).toBe(true)
    expect(source.title).toBe('主臥')
  })

  it('never offers the case name as the first title, only as a choice', () => {
    const source = caseSource(7, found([sheet('客廳', [item(1)])]))
    expect(firstChoices(source).title).toBe('材質板')
    expect(source.titles).toEqual(['材質板', '大安路 陳宅'])
  })

  it('takes one scene from each space, the cover first, and at most 12 pieces and 6 colours', () => {
    const spaces = ['客廳', '主臥', '廚房', '客浴', '書房'].map((name, index) => {
      const own = sheet(name, [item(index * 10 + 1, '', '', { cover: name === '主臥' }), item(index * 10 + 2)])
      return { ...own, boards: [{ ...own.boards[0], colors: [{ name: '', hex: `#00000${index}` }, { name: '', hex: `#11111${index}` }] }] }
    })
    const source = caseSource(7, found(spaces, Array.from({ length: 14 }, (_, index) => choice(index + 1))))
    const shown = shownBoard(source, firstChoices(source))
    expect(shown.lead?.key).toBe('photo-11')
    expect(shown.pieces).toHaveLength(11)
    expect(shown.colors).toHaveLength(6)
    expect(isFull(shown, 'photo-1')).toBe(true)
    expect(isFull(shown, 'color-#000004')).toBe(true)
  })

  it('shows the same material once and leaves prices out', () => {
    const living = sheet('客廳', [item(1), item(2, '地板', '橡木 1'), item(3, '窗簾', '米灰 NT$480/碼')], { choices: [1] })
    const source = spaceSource(7, found([living], [choice(1, { location: '客廳' })]), living)
    expect(keysOf(source)).toEqual(['photo-1', 'photo-101', 'photo-3'])
    expect(source.pieces.find(({ key }) => key === 'photo-3')?.spec).toBe('米灰')
  })

  it('takes one scheme, with the settled materials only when the client chose it', () => {
    const option = (id: number, name: string, chosen: boolean, photoId: number): ProposalOption => ({ id, name, description: '', chosen, sections: [{ id, name: '客廳', description: '', colors: [], items: [item(photoId)] }] })
    const proposal = { caseId: 7, groupId: 3, options: [option(1, '木質', false, 1), option(2, '石材', true, 2)] }
    const spaces = found([], [choice(1)])
    expect(keysOf(schemeSource(proposal, 0, spaces))).toEqual(['photo-2', 'photo-101'])
    expect(keysOf(schemeSource(proposal, 1, spaces))).toEqual(['photo-1'])
    expect(schemeSource(proposal, 1, spaces).title).toBe('木質')
  })

  it('keeps vendors and prices of the material library off the board', () => {
    const material = (id: number): Material => ({ id, trade: '泥作', name: `磁磚 ${id}`, spec: '霧面', vendor: '大同建材', vendorContact: '', price: 1800, unit: '坪', note: '', photoIds: id === 2 ? [] : [id], leadDays: 0, createdAt: '', updatedAt: '' })
    const source = librarySource([1, 2, 3].map(material))
    expect(keysOf(source)).toEqual(['material-1', 'material-3'])
    expect(JSON.stringify(source)).not.toMatch(/大同|1800/)
  })

  it('knows when a space has nothing to show', () => {
    const empty = { ...sheet('玄關', []), boards: [] }
    expect(hasBoardPieces(found([empty]))).toBe(false)
    expect(hasBoardPieces(found([{ ...empty, choices: [1] }], [choice(1)]))).toBe(true)
    expect(hasBoardPieces(found([sheet('玄關', [])]))).toBe(true)
  })
})

describe('what the designer changes', () => {
  const source = caseSource(7, found([sheet('客廳', [item(1), item(2, '地板', '橡木'), item(3, '壁磚', '霧綠'), item(4, '窗簾', '米灰')])]))

  it('drops, brings back, reorders and changes the lead', () => {
    const start = firstChoices(source)
    const shown = shownBoard(source, start)
    expect(canMove(shown, 'photo-2', -1)).toBe(false)
    expect(canMove(shown, 'photo-1', 1)).toBe(false)
    const later = moved(start, shown, 'photo-2', 1)
    expect(shownBoard(source, later).pieces.map(({ key }) => key)).toEqual(['photo-3', 'photo-2', 'photo-4'])
    const without = leaveOut({ ...later, lead: 'photo-3' }, 'photo-3')
    expect(shownBoard(source, without).lead?.key).toBe('photo-1')
    expect(shownBoard(source, without).restPieces.map(({ key }) => key)).toEqual(['photo-3'])
    expect(shownBoard(source, putBack(without, 'photo-3')).pieces.map(({ key }) => key)).toEqual(['photo-2', 'photo-4', 'photo-3'])
  })

  it('remembers the choices on this device and takes in what is new', () => {
    const start = firstChoices(source)
    keepChoices(source.scope, { ...leaveOut(start, 'photo-2'), title: '帶去磁磚行', style: 'stacked', lead: 'photo-4' })
    const grown = caseSource(7, found([sheet('客廳', [item(1), item(2, '地板', '橡木'), item(3, '壁磚', '霧綠'), item(5, '五金', '黑鐵')])]))
    const back = savedChoices(grown)
    expect(back).toMatchObject({ title: '帶去磁磚行', style: 'stacked', lead: '' })
    const shown = shownBoard(grown, back)
    expect([shown.lead?.key, ...shown.pieces.map(({ key }) => key)]).toEqual(['photo-1', 'photo-3', 'photo-5'])
  })

  it('starts over when what is stored cannot be read', () => {
    localStorage.setItem(`materialBoard:${source.scope}`, JSON.stringify({ title: 1 }))
    expect(savedChoices(source)).toEqual(firstChoices(source))
  })

  it('leaves the studio out when asked and names files and pieces in words', () => {
    const start = firstChoices(source)
    const shown = shownBoard(source, start)
    expect(boardContent(shown, { ...start, studio: false }, { name: '光合' }).studio).toBeNull()
    expect(pieceWords(shown.pieces[0])).toBe('地板，橡木，客廳')
    expect(shown.lead && pieceWords(shown.lead)).toBe('客廳照片')
    expect(boardFileName('A/B 主臥: 2樓')).toBe('A B 主臥 2樓.jpg')
    expect(boardFileName(' ')).toBe('材質板.jpg')
  })
})
