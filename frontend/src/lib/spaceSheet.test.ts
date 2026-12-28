import { describe, expect, it } from 'vitest'
import type { CaseSpaces, SpaceChoice, Light } from '../api/types.ts'
import { cabinetOf, caseSpacesOf, doorOf, airconOf, finishOf, itemOf, needOf, outletOf, room, spaceOf } from '../test/spaces.ts'
import { coverOf, missingInShort, missingText, settledText, spacesAround, viewSpace } from './spaceSheet.ts'

const wood: SpaceChoice = { id: 1, location: '全室', item: '木地板', spec: '橡木', trade: '木作', options: 1, status: 'confirmed', photoIds: [91] }
const lamp: SpaceChoice = { id: 2, location: '主臥', item: '壁燈', spec: '', trade: '水電', options: 2, status: 'waiting', photoIds: [] }

const viewIn = (found: CaseSpaces, at = 0) => viewSpace(7, spacesAround(found), found.spaces[at])

describe('space sheet', () => {
  it('counts what is settled and names what is not, each leading to its own list', () => {
    const view = viewIn(
      caseSpacesOf(
        [
          spaceOf('主臥', {
            rooms: [room('主臥')],
            surfaces: [finishOf(11, '主臥', 'floor', { selectionId: 1 }), finishOf(12, '主臥', 'ceiling', { material: '平釘' }), finishOf(13, '主臥', 'skirting', { skipped: true })],
            choices: [2],
            cabinets: [cabinetOf(21, '衣櫃', 240), cabinetOf(22, '床頭櫃', null), cabinetOf(23, '書架', 90, { kind: '業主想加' })],
            outlets: [outletOf(31, '床頭', 60), outletOf(32, '冷氣', null)],
            items: [itemOf(41, '床', true, ['width']), itemOf(42, '掛畫', false)],
            needs: [needOf(51, '化妝桌'), needOf(52, '長大衣', { status: 'planned' }), needOf(53, '養貓', { priority: 'fact' })],
          }),
        ],
        { choices: [wood, lamp] },
      ),
    )
    expect(view.gaps.map(({ label, names, to }) => [label, names.join('、'), to])).toEqual([
      ['沒選', '牆面', `/cases/7/surfaces?room=${encodeURIComponent('主臥')}&surface=wall`],
      ['業主還沒確認', '壁燈', '/cases/7?tab=selections#selection-2'],
      ['櫃子缺尺寸', '床頭櫃', '/cases/7/cabinets?item=22'],
      ['業主想加櫃子', '書架', '/cases/7/cabinets?item=23'],
      ['插座沒定高度', '冷氣', '/cases/7/outlets?item=32'],
      ['家電家具沒齊', '床', '/cases/7?tab=selections#item-sizes'],
      ['需求沒處理', '化妝桌', '/cases/7/needs?item=51'],
    ])
    expect(settledText(view)).toBe('定了 6／13')
    expect(missingText(view)).toBe('牆面、壁燈、床頭櫃尺寸等 7 項')
    expect(view.absent).toEqual(['light', 'door', 'aircon', 'photo'])
    expect(view.surfaces[0].photo).toBe(91)
  })

  it('counts a door as settled once its doorway and its swing are known', () => {
    const doors = [doorOf(71, '房間門', '往內推，鉸鏈在左'), doorOf(72, '穀倉門', ''), doorOf(73, '房間門', '', { widthCm: null }), doorOf(74, '業主想加', '', { place: '想要拉門', opening: '' })]
    const view = viewIn(caseSpacesOf([spaceOf('主臥', { doors })]))
    expect(settledText(view)).toBe('定了 1／4')
    expect(view.gaps.map(({ label, names, to }) => [label, names.join('、'), to])).toEqual([
      ['門沒定開向', '穀倉門', '/cases/7/doors?item=72'],
      ['門沒定尺寸', '房間門', '/cases/7/doors?item=73'],
      ['業主想加門', '想要拉門', '/cases/7/doors?item=74'],
    ])
    expect(missingText(view)).toBe('穀倉門開向、房間門尺寸和開向、想要拉門')
  })

  it('keeps a door without a lock and a light without a colour open', () => {
    const light = { id: 81, space: '主臥', kind: '嵌燈', quantity: 1, lengthCm: null, watts: 9, kelvin: null, purpose: '床頭', model: '', hole: '', note: '' } as Light
    const view = viewIn(caseSpacesOf([spaceOf('主臥', { doors: [doorOf(71, '房間門', '往內推，鉸鏈在左', { lock: '' })], lights: [light] })]))
    expect(settledText(view)).toBe('定了 0／2')
    expect(view.gaps.map(({ label }) => label)).toEqual(['燈沒定瓦數或色溫', '門沒定材質或鎖'])
    expect(missingText(view)).toBe('床頭色溫、房間門鎖')
  })

  it('counts an air conditioner as settled once nothing about it is missing', () => {
    const aircons = [airconOf(71, '壁掛式', 3600), airconOf(72, '吊隱式', null, { place: '走道天花' }), airconOf(73, '窗型', 2200, { place: '窗戶', outdoor: '', drain: '' }), airconOf(74, '業主想加', null, { place: '書桌很熱' })]
    const view = viewIn(caseSpacesOf([spaceOf('主臥', { aircons })]))
    expect(settledText(view)).toBe('定了 2／4')
    expect(view.gaps.map(({ label, names, to }) => [label, names.join('、'), to])).toEqual([
      ['冷氣還沒定完', '吊隱式冷氣', '/cases/7/aircons?item=72'],
      ['業主想加冷氣', '書桌很熱', '/cases/7/aircons?item=74'],
    ])
    expect(missingText(view)).toBe('吊隱式冷氣大小、書桌很熱')
  })

  it('keeps a number in a name apart and sums up several of one kind in short', () => {
    const view = viewIn(caseSpacesOf([spaceOf('主臥', { outlets: [outletOf(1, '用途 5', null), outletOf(2, '用途 25', null)], needs: [needOf(51, '化妝桌')] })]))
    expect(missingText(view)).toBe('用途 5 高度、用途 25 高度、1 項需求')
    expect(missingInShort(view)).toBe('插座高度、1 項需求')
  })

  it('counts a material only once when it is already on a surface of the room', () => {
    const view = viewIn(caseSpacesOf([spaceOf('主臥', { rooms: [room('主臥')], surfaces: [finishOf(11, '主臥', 'floor', { selectionId: 2 })], choices: [2] })], { choices: [lamp] }))
    expect([view.total, view.choices.length]).toEqual([4, 0])
  })

  it('keeps both finishes when two spellings of one room each have a floor', () => {
    const view = viewIn(caseSpacesOf([spaceOf('主臥', { names: ['主臥', '主臥室'], rooms: [room('主臥')], surfaces: [finishOf(11, '主臥室', 'floor', { material: '磁磚' }), finishOf(12, '主臥', 'floor', { material: '木地板' })] })]))
    expect(view.surfaces.filter(({ surface }) => surface === 'floor').map(({ label, view: { title } }) => [label, title])).toEqual([
      ['地板', '木地板'],
      ['地板 主臥室', '磁磚'],
    ])
  })

  it('asks for finishes only once the case has a finish schedule, and calls four empty ones 面材', () => {
    expect(settledText(viewIn(caseSpacesOf([spaceOf('主臥', { rooms: [room('主臥')] })])))).toBe('還沒開始')
    const scheduled = caseSpacesOf([spaceOf('主臥', { rooms: [room('主臥')] }), spaceOf('客廳', { surfaces: [finishOf(1, '客廳', 'floor', { material: '木地板' })] })])
    expect(missingText(viewIn(scheduled))).toBe('面材')
    expect(settledText(viewIn(scheduled))).toBe('定了 0／4')
  })

  it('says nothing about progress for a space that only holds things without a decision', () => {
    const view = viewIn(caseSpacesOf([spaceOf('未分空間', { kind: 'unplaced', quoteLines: [{ trade: '清潔', name: '細清', unit: '式', quantityMilli: 1000, unitPrice: 5000, brandModel: '', amount: 5000 }] })]))
    expect([settledText(view), view.absent]).toEqual(['', []])
  })

  it('shows the chosen scheme first, then the latest same-angle photo, then the site', () => {
    const spots = [{ id: 1, caseId: 7, name: '主臥', photos: [{ id: 5, takenOn: '2026-11-01' }, { id: 6, takenOn: '2026-12-01' }], pair: null }]
    const sitePhotos = [{ id: 9, takenOn: '2026-12-02', summary: '' }]
    const boards = [{ proposalId: 3, title: '風格', option: 'A', decided: true, name: '主臥', description: '', colors: [], items: [{ id: 1, photoId: 4, title: '', spec: '', reaction: '' as const }] }]
    expect([coverOf({ boards, spots, sitePhotos }), coverOf({ boards: [], spots, sitePhotos }), coverOf({ boards: [], spots: [], sitePhotos }), coverOf({ boards: [], spots: [], sitePhotos: [] })]).toEqual([4, 6, 9, null])
  })
})
