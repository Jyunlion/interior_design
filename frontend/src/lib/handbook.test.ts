import { describe, expect, it } from 'vitest'
import type { FinalDesign, Furnishing, HandbookChoices, Light, SpaceChoice, SpaceSheet } from '../api/types.ts'
import { cabinetOf, doorOf, airconOf, caseSpacesOf, finishOf, itemOf, needOf, outletOf, room, spaceOf } from '../test/spaces.ts'
import { type Book, buildBook, chosenRooms, contentKey, openCount, openOnPaper, partsIn, toggled, wordsFor } from './handbook.ts'

const choiceOf = (id: number, location: string, item: string, change: Partial<SpaceChoice> = {}): SpaceChoice => ({ id, location, item, spec: '', trade: '木作', options: 1, status: 'confirmed', photoIds: [], ...change })

const furnishingOf = (name: string, state: Furnishing['state'], change: Partial<Furnishing> = {}): Furnishing => ({ space: '主臥', name, state, spec: '', price: null, budget: 0, ...change }) as Furnishing

const lightOf = (id: number, kind: string, change: Partial<Light> = {}) => ({ id, space: '主臥', kind, quantity: 1, lengthCm: null, watts: null, kelvin: null, purpose: '', model: '', hole: '', note: '', ...change }) as Light

const everything: HandbookChoices = { hiddenParts: [], hiddenRooms: [], withOpen: false }

type Case = { choices?: SpaceChoice[]; furnishings?: { name: string; items: Furnishing[] }[]; open?: FinalDesign['open']; clientName?: string }

const sourcesOf = (spaces: SpaceSheet[], { choices = [], furnishings = [], open = [], clientName = '陳小姐' }: Case = {}) => ({ caseId: 7, spaces: caseSpacesOf(spaces, { choices, clientName }), furnishings: { rooms: furnishings }, final: { open } })

const blockIn = ({ rooms }: Book, part: string, at = 0) => rooms[at].blocks.find((block) => block.part === part)

const rowsIn = (book: Book, part: string) => blockIn(book, part)?.lines.map(({ title, detail, value }) => [title, detail, value])

describe('buildBook', () => {
  it('prints what is settled in a room and lists the rest as open', () => {
    const wood = choiceOf(1, '全室', '木地板', { spec: '橡木', photoIds: [91] })
    const lamp = choiceOf(2, '主臥', '壁板', { status: 'waiting' })
    const book = buildBook(
      sourcesOf(
        [
          spaceOf('主臥', {
            rooms: [room('主臥')],
            surfaces: [finishOf(11, '主臥', 'floor', { selectionId: 1 }), finishOf(12, '主臥', 'ceiling', { material: '平頂' }), finishOf(13, '主臥', 'skirting', { skipped: true })],
            choices: [2],
            cabinets: [cabinetOf(21, '衣櫃', 240), cabinetOf(22, '床頭櫃', null)],
            lights: [lightOf(61, '崁燈', { quantity: 4, watts: 9, kelvin: 3000 }), lightOf(62, '燈條')],
            doors: [doorOf(71, '房間門', '往內推，鉸鏈在左', { lock: '水平鎖 NT$ 900' }), doorOf(72, '穀倉門', '')],
            aircons: [airconOf(71, '壁掛式', 3600, { outdoor: '後陽台 NT$ 900' }), airconOf(72, '吊隱式', null)],
            outlets: [outletOf(31, '床頭', 60), outletOf(32, '冷氣', null)],
            items: [itemOf(41, '冰箱', true, ['width'])],
            needs: [needOf(51, '化妝桌')],
          }),
          spaceOf('全室', { kind: 'whole', choices: [1] }),
        ],
        { choices: [wood, lamp] },
      ),
      'client',
    )
    expect(book.rooms.map(({ name }) => name)).toEqual(['主臥'])
    expect(blockIn(book, 'materials')?.swatches).toEqual([{ photoId: 91, place: '地板', title: '木地板', spec: '橡木' }])
    expect(rowsIn(book, 'materials')).toEqual([['天花', '平頂', ''], ['踢腳', '不做', '']])
    expect(rowsIn(book, 'cabinets')?.map(([title]) => title)).toEqual(['衣櫃'])
    expect(rowsIn(book, 'lights')).toEqual([['崁燈', '9W・3000K', '×4']])
    expect(rowsIn(book, 'doors')).toEqual([['房間門', '單開，往內推，鉸鏈在左・木紋美耐板・鎖 水平鎖', '寬 90 × 高 210 cm']])
    expect(rowsIn(book, 'aircons')).toEqual([['壁掛式', '床尾上方・室外機在後陽台・自然排水・220V 專用迴路', '3.6 kW']])
    expect(rowsIn(book, 'outlets')).toEqual([['床頭', '雙插座', '×1・離地 60 cm']])
    expect(blockIn(book, 'sizes')).toBeUndefined()
    const [{ name, items }] = openOnPaper(book.open, everything, wordsFor('client', ''))
    expect([name, ...items.map(({ title, paper }) => `${title} ${paper}`)]).toEqual(['主臥', '牆面 還沒選', '壁板 等確認', '床頭櫃 尺寸還沒定', '冷氣 高度還沒定', '燈條 長度還沒定', '穀倉門 開向還沒定', '吊隱式冷氣 規格還沒定完', '冰箱 尺寸還沒定'])
    expect(openCount(book.open)).toBe(9)
  })

  it('shows a piece of furniture once, with neither its budget nor its price', () => {
    const sofa = choiceOf(3, '主臥', '沙發', { spec: '布面 NT$ 48,000', photoIds: [93] })
    const book = buildBook(
      sourcesOf([spaceOf('主臥', { choices: [3], items: [{ ...itemOf(41, '沙發', true), size: { ...itemOf(41, '沙發', true).size, plan: 'buy', widthMm: 2200, depthMm: 900, heightMm: 800 } }] })], {
        choices: [sofa],
        furnishings: [{ name: '主臥', items: [furnishingOf('沙發', 'ready' as Furnishing['state'], { selectionId: 3, itemId: 41, photoId: 93, spec: '布面 NT$ 48,000', budget: 65000, price: { min: 48000, max: 48000 } }), furnishingOf('地毯', 'idea')] }],
      }),
      'client',
    )
    expect(book.rooms[0].blocks.map(({ part }) => part)).toEqual(['furnishings'])
    expect(blockIn(book, 'furnishings')?.swatches.map(({ title }) => title)).toEqual(['沙發'])
    expect(JSON.stringify(book)).not.toMatch(/48,?000|65,?000/)
    expect(book.open.flatMap(({ items }) => items.map(({ title }) => title))).toEqual(['地毯'])
  })

  it('keeps phone numbers off the paper, and the name of the client off the copy for crews', () => {
    const sources = sourcesOf([spaceOf('陳小姐房', { cabinets: [cabinetOf(21, '衣櫃', 240, { space: '陳小姐房', note: '林美華要的把手，廠商 0912-345-678' })] })], { clientName: '林美華' })
    const [client, crew] = (['client', 'crew'] as const).map((audience) => JSON.stringify(buildBook(sources, audience).rooms))
    expect(client).toContain('林美華要的把手')
    expect(client + crew).not.toContain('345')
    expect(crew).not.toContain('林美華')
  })

  it('prefers the photos of the chosen proposal and says when none is chosen yet', () => {
    const item = (photoId: number, title = '', cover = false) => ({ id: photoId, photoId, title, spec: '', reaction: '' as const, cover })
    const board = (option: string, decided: boolean, items: ReturnType<typeof item>[]) => ({ proposalId: 1, title: '提案', option, decided, name: '主臥', description: '', colors: [{ name: '橡木', hex: '#c4a37a' }], items })
    const decided = buildBook(sourcesOf([spaceOf('主臥', { boards: [board('甲', false, [item(1)]), board('乙', true, [item(2, '床頭'), item(3, '窗邊', true)])] })]), 'client').rooms[0]
    expect(decided.photos).toEqual([{ id: 3, caption: '窗邊' }, { id: 2, caption: '床頭' }])
    expect(decided.colors).toHaveLength(1)
    const waiting = buildBook(sourcesOf([spaceOf('主臥', { boards: [board('甲', false, [item(1)])] })]), 'client').rooms[0]
    expect(waiting.photos).toEqual([{ id: 1, caption: '還沒選定的提案' }])
    expect(waiting.colors).toEqual([])
  })

  it('leaves quotes and change orders off the open page for crews', () => {
    const open = [{ kind: 'quote', names: ['報價單'], sent: true }, { kind: 'cabinets', names: ['櫃體表'], sent: true }] as unknown as FinalDesign['open']
    const onPaper = (audience: 'client' | 'crew') => openOnPaper(buildBook(sourcesOf([], { open }), audience).open, everything, wordsFor(audience, '')).flatMap(({ items }) => items.map(({ title }) => title))
    expect(onPaper('client')).toEqual(['報價單', '櫃體表'])
    expect(onPaper('crew')).toEqual(['櫃體表'])
  })
})

describe('choices', () => {
  const book = buildBook(
    sourcesOf([spaceOf('主臥', { cabinets: [cabinetOf(21, '衣櫃', 240)], outlets: [outletOf(31, '床頭', 60)] }), spaceOf('', { kind: 'unplaced', cabinets: [cabinetOf(22, '鞋櫃', 120), cabinetOf(23, '層架', null)] })]),
    'client',
  )

  it('hides parts and rooms, those without a room included', () => {
    expect(partsIn(book.rooms)).toEqual(['cabinets', 'outlets'])
    expect(chosenRooms(book.rooms, { ...everything, hiddenParts: ['cabinets'] }).map(({ name, blocks }) => [name, blocks.length])).toEqual([['主臥', 1]])
    const hiddenRooms = [book.rooms[1].key]
    expect(hiddenRooms).toEqual(['其他項目'])
    expect(chosenRooms(book.rooms, { ...everything, hiddenRooms }).map(({ name }) => name)).toEqual(['主臥'])
    expect(openOnPaper(book.open, { ...everything, hiddenRooms }, wordsFor('client', ''))).toEqual([])
  })

  it('turns one on and off', () => {
    expect(toggled(toggled(['a'], 'b'), 'a')).toEqual(['b'])
  })

  it('has the same key for the same content only', () => {
    expect(contentKey(book.rooms)).toMatch(/^[0-9a-f]{16}$/)
    expect(contentKey(structuredClone(book.rooms))).toBe(contentKey(book.rooms))
    expect(contentKey(book.rooms.slice(1))).not.toBe(contentKey(book.rooms))
  })
})
