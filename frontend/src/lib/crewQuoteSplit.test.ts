import { describe, expect, it } from 'vitest'
import { readCrewQuote, readSplitRow, rowsTotal, type CrewQuoteRow } from './crewQuoteText.ts'

function shownRow(row: CrewQuoteRow): string {
  const quantity = row.quantityMilli === null ? '' : `${row.quantityMilli / 1000}`
  const price = row.price === null ? '沒價錢' : `${{ unit: '單價', total: '總價', unsure: '?' }[row.kind]}${row.price}`
  return [row.section && `[${row.section}]`, row.name, `${quantity}${row.unit}`, price, row.later || (row.declined ? '不做' : ''), row.pieces.length > 1 ? `像${row.pieces.length}項` : ''].filter(Boolean).join('｜')
}

const shown = (text: string) => readCrewQuote(text).rows.map(shownRow)

describe('several prices on one line', () => {
  it.each<[string, string[]]>([
    ['配線一萬二、插座 @350 共 20 個、燈具另計', ['配線｜?12000', '插座｜20個｜單價350', '燈具｜沒價錢｜另計']],
    ['配線一萬二，插座 @350 共 20 個，燈具另計', ['配線｜?12000', '插座｜20個｜單價350', '燈具｜沒價錢｜另計']],
    ['配線12,000、插座7,000', ['配線｜?12000', '插座｜?7000']],
    ['配線12,000,插座7,000,配電箱1式8,500', ['配線｜?12000', '插座｜?7000', '配電箱｜1式｜單價8500']],
    ['配線１２，０００，插座７，０００', ['配線｜?12000', '插座｜?7000']],
    ['客廳地磚10坪 每坪2,800，浴室壁磚 12.5坪 每坪2,600，門檻1支1,200', ['客廳地磚｜10坪｜單價2800', '浴室壁磚｜12.5坪｜單價2600', '門檻｜1支｜單價1200']],
    ['天花板8坪，每坪3500，含料', ['天花板｜8坪｜單價3500']],
    ['天花板每坪3500、油漆每坪850', ['天花板｜坪｜單價3500', '油漆｜坪｜單價850']],
    ['60x60地磚 10坪 @2800、30x60壁磚 12坪 @2600', ['60x60地磚｜10坪｜單價2800', '30x60壁磚｜12坪｜單價2600']],
    ['鐵窗3x4尺 2樘 每樘9500、紗窗 2樘 每樘1500', ['鐵窗3x4尺｜2樘｜單價9500', '紗窗｜2樘｜單價1500']],
    ['拆除一式3萬5、清運2車 6500/車、保護工程一式8千', ['拆除｜1式｜單價35000', '清運｜2車｜單價6500', '保護工程｜1式｜單價8000']],
    ['配管連工帶料一式4萬5、打牆另外算', ['配管｜1式｜單價45000', '打牆｜沒價錢｜另外算']],
    ['插座12個350元、開關8個300元，總共6600', ['插座｜12個｜單價350', '開關｜8個｜單價300']],
    ['插座12個，350元，共4200', ['插座｜12個｜單價350']],
    ['插座12個，共4200、開關8個，共2400', ['插座｜12個｜總價4200', '開關｜8個｜總價2400']],
    ['插座，12個，350元、開關，8個，@300', ['插座｜12個｜?350', '開關｜8個｜單價300']],
    ['1.配線12000、2.插座7000、3.燈具另計', ['配線｜?12000', '插座｜?7000', '燈具｜沒價錢｜另計']],
    ['一、配線12000', ['配線｜?12000']],
    ['1、插座 12個 350', ['插座｜12個｜?350']],
    ['主浴：防水9000、地磚28000、馬桶安裝1500', ['[主浴]｜防水｜?9000', '[主浴]｜地磚｜?28000', '[主浴]｜馬桶安裝｜?1500']],
    ['水電報價如下：配線12000、插座7000', ['配線｜?12000', '插座｜?7000']],
    ['插座：12個 @350、開關：8個 @300', ['插座｜12個｜單價350', '開關｜8個｜單價300']],
    ['廚房、客廳配線 12000', ['廚房、客廳配線｜?12000']],
    ['插座、開關共20個 7000', ['插座、開關｜20個｜?7000']],
    ['燈具、窗簾另計', ['燈具、窗簾｜沒價錢｜另計']],
    ['12/30進場，配線一萬二，工期5天', ['配線｜?12000']],
    ['2026/12/28報價，配線一萬二、插座7000', ['配線｜?12000', '插座｜?7000']],
    ['配線一萬二、插座7000，有問題打0912-345-678', ['配線｜?12000', '插座｜?7000']],
    ['配線12000（含穿線、結線），插座7000', ['配線 (含穿線、結線)｜?12000', '插座｜?7000']],
    ['落地窗 1樘 38,000，含紗窗', ['落地窗 含紗窗｜1樘｜單價38000']],
    ['3、4樓搬運 3000', ['3、4樓搬運｜?3000']],
    ['弱電箱免費、對講機移位2,500', ['弱電箱｜沒價錢｜免費', '對講機移位｜?2500']],
    ['舊管線拆除不做、新配管18000', ['舊管線拆除｜沒價錢｜不做', '新配管｜?18000']],
    ['配線12000，發票另加5%', ['配線｜?12000']],
    ['配線12000含稅', ['配線｜?12000']],
    ['插座12個、開關8個，總共7000', ['插座｜12個｜沒價錢', '開關｜8個｜沒價錢']],
    ['衛浴安裝：馬桶2組每組1500、面盆2組每組1200、龍頭另計', ['馬桶｜2組｜單價1500', '面盆｜2組｜單價1200', '龍頭｜沒價錢｜另計']],
    ['插座@350共20個,專用迴路3,500/迴 2迴', ['插座｜20個｜單價350', '專用迴路｜2迴｜單價3500']],
    ['油漆全室45坪850，批土另計', ['油漆全室｜45坪｜?850', '批土｜沒價錢｜另計']],
    ['鋁窗150x120cm 2樘 19000、氣密窗1樘12000', ['鋁窗150x120cm｜2樘｜?19000', '氣密窗｜1樘｜單價12000']],
    ['拆除3萬5，清運另計，預計12/30進場', ['拆除｜?35000', '清運｜沒價錢｜另計']],
    ['配線12,000元整，插座7,000元整', ['配線｜?12000', '插座｜?7000']],
    ['配線12000，匯款帳號822-123456789012', ['配線｜?12000']],
    ['三折門1樘18000、折疊門五金3500', ['三折門｜1樘｜單價18000', '折疊門五金｜?3500']],
    ['6F-1搬運3000、吊車1趟8000', ['6F-1搬運｜?3000', '吊車｜1趟｜單價8000']],
    ['插座和開關20個7000、阿明 0912345678', ['插座和開關｜20個｜?7000']],
    ['老闆好，配線一萬二、插座七千，謝謝', ['配線｜?12000', '插座｜?7000']],
  ])('%s', (text, rows) => {
    expect(shown(text)).toEqual(rows)
  })

  it('keeps what is not a price as a note, a total or a discount of its own', () => {
    expect(readCrewQuote('配線12000、插座7000，總共19000，工期5天')).toMatchObject({ total: 19_000, remark: '工期5天' })
    expect(readCrewQuote('配線 $12,000、插座 $7,000 共$19,000')).toMatchObject({ total: 19_000, rows: [{ price: 12_000 }, { price: 7000, statedTotal: null }] })
    expect(readCrewQuote('配線12000、插座7000，扣2000')).toMatchObject({ total: null, discount: 2000 })
    expect(readCrewQuote('配線12000、插座7000，折讓1,000，算18000')).toMatchObject({ total: 18_000, discount: 1000 })
    expect(readCrewQuote('配線12000、插座7000，不含料').withMaterials).toBe(false)
    expect(readCrewQuote('配線12000，發票另加5%')).toMatchObject({ tax: 0, remark: '發票另加5%' })
    expect(readCrewQuote('配線12000含稅')).toMatchObject({ tax: 0, remark: '配線12000含稅' })
    expect(readCrewQuote('配線12000、燈具另計').remark).toBe('燈具另計')
  })

  it.each<[string, number | null, number]>([
    ['配線12000\n算你便宜2000', null, 2000],
    ['配線12000\n幫你少收500', null, 500],
    ['配線12000\n折讓2000就好', null, 2000],
    ['配線12000 折讓一千', null, 1000],
    ['配線12000\n便宜算1萬', 10_000, 0],
    ['配線12000\n優惠價10000', 10_000, 0],
    ['配線12000\n扣掉零頭算您11,500', 11_500, 0],
  ])('tells a deduction from a total: %s', (text, total, discount) => {
    const read = readCrewQuote(text)
    expect([rowsTotal(read.rows), read.total, read.discount]).toEqual([12_000, total, discount])
  })

  it.each(['配線12000 打九折', '總共52000打95折', '配線12000、插座7000打9折'])('asks for the price after a percentage off: %s', (text) => {
    expect(readCrewQuote(text).rows.at(-1)?.problem).toContain('請改成折後的錢')
  })
})

describe('what the crew leaves out', () => {
  const noted = (text: string) => readCrewQuote(text).others.filter(({ kind }) => kind === 'note').map((line) => line.text)

  it.each<[string, string[], string]>([
    ['不含燈具', [], '不含燈具'],
    ['※以上不含燈具及安裝', [], '※以上不含燈具及安裝'],
    ['不包含冷氣', [], '不包含冷氣'],
    ['不含燈具3盞', [], '不含燈具3盞'],
    ['不含燈具 約3000', [], '不含燈具 約3000'],
    ['配線一萬二、不含燈具、插座@350共20個', ['配線｜?12000', '插座｜20個｜單價350'], '不含燈具'],
    ['配線12000、不含燈具、衛浴設備、插座3500', ['配線｜?12000', '插座｜?3500'], '不含燈具、衛浴設備'],
    ['配線12000 不含燈具', ['配線｜?12000'], '不含燈具'],
    ['不含燈具 配線 12000', ['配線｜?12000'], '不含燈具'],
    ['廚具、不含龍頭、45000', ['廚具｜?45000'], '不含龍頭'],
  ])('is noted, never an item to price: %s', (text, rows, note) => {
    expect(shown(text)).toEqual(rows)
    expect(noted(text)).toEqual([note])
    expect(readCrewQuote(text).remark).toBe(note)
  })

  it('covers a list under a title and a row of a table', () => {
    expect(noted('配線 12000\n不含：\n燈具\n衛浴設備\n\n弱電')).toEqual(['不含燈具', '不含衛浴設備', '弱電'])
    const table = readCrewQuote('項目\t數量\t單價\n配線\t1\t12000\n不含燈具\t\t')
    expect([table.rows.map(({ name }) => name), table.remark]).toEqual([['配線'], '不含燈具'])
  })

  it('keeps a total beside it, and what an item itself does not include', () => {
    expect(readCrewQuote('以上不含燈具總共45000')).toMatchObject({ rows: [], total: 45_000, remark: '以上不含燈具' })
    expect(readCrewQuote('合計45000不含燈具')).toMatchObject({ rows: [], total: 45_000, remark: '不含燈具' })
    expect(shown('廚具、不含龍頭 45000')).toEqual(['廚具、不含龍頭｜?45000'])
    expect(shown('木作天花板不含油漆 3800/坪 12坪')).toEqual(['木作天花板不含油漆｜12坪｜單價3800'])
    expect(readCrewQuote('配線 12000，不含料').withMaterials).toBe(false)
  })

  it('does not name the price under it', () => {
    expect(readCrewQuote('不含燈具\n12個 350').rows.map(({ name, problem }) => [name, problem])).toEqual([['', '看不出是哪一項']])
  })
})

describe('the salutation', () => {
  it.each(['王設計師您好，', '王設計師 ', 'Amy您好，', '設計師好 ', '林姐，', 'Hi 小林，', 'Dear 設計師：', '親愛的設計師，', '各位好，', '小林你好 我是阿明 ', '王設計師您好\n', '陳小姐\n'])('is not part of the first item: %s', (greeting) => {
    expect(shown(`${greeting}配線 12000、插座 3500`)).toEqual(['配線｜?12000', '插座｜?3500'])
    expect(readCrewQuote(`${greeting}配線 12000`).others.map(({ kind }) => kind)).toEqual(['chat'])
    expect(readCrewQuote(`${greeting}配線 12000`).remark).toBe('')
  })

  it('does not name a price under it either', () => {
    expect(readCrewQuote('陳先生好\n1200').rows.map(({ name }) => name)).toEqual([''])
  })

  it.each(['老闆門 12000', '小姐房油漆 12000', '大姐頭櫃 12000', '主臥 12000'])('leaves item names alone: %s', (text) => {
    expect(shown(text)).toEqual([text.replace(' ', '｜?')])
  })
})

describe('a line that is hard to split', () => {
  it.each<[string, string[]]>([
    ['配線12000 插座7000 燈具3000', ['配線 12000', '插座 7000', '燈具 3000']],
    ['配線一萬二 插座 @350 共20個', ['配線 一萬二', '插座 @350 共 20個']],
    ['配線12000+插座7000', ['配線 12000', '插座 7000']],
    ['配線12000/插座7000', ['配線 12000', '插座 7000']],
    ['配線一萬二插座七千', ['配線 一萬二', '插座 七千']],
    ['配線12000 燈具另計', ['配線 12000', '燈具另計']],
    ['插座12個、開關8個 共7000', ['插座 12個', '開關 8個 共 7000']],
    ['地磚、壁磚各28000', ['地磚 28000', '壁磚 28000']],
    ['插座和開關各10個 @350', ['插座 10個 @350', '開關 10個 @350']],
  ])('%s', (text, pieces) => {
    const flagged = readCrewQuote(text).rows.filter(({ problem }) => problem !== '')
    expect(flagged.map((row) => row.pieces.map((piece) => piece.replace(/(?<=[\u4e00-\u9fff])(?=\d)|(?<=線|座)(?=[一七])/g, ' ').replace(/\s+/g, ' ')))).toEqual([pieces])
    expect(flagged[0].problem).toContain('像有好幾項')
  })

  it.each(['插座 12個 @350', '配管 一式4萬5 (含打牆)', '衛浴拆除 2間 含清運 24000', '1/2"不鏽鋼管 20米 @180', '3間浴室防水 27000', '各式五金 3000'])('does not call one item several: %s', (text) => {
    expect(readCrewQuote(text).rows.map(({ pieces }) => pieces)).toEqual([[]])
  })

  it('splits by hand into one row for each line, keeping the place and what is quoted apart', () => {
    const [row] = readCrewQuote('主浴：\n配線12000 插座 @350 共20個 燈具另計').rows
    const split = readSplitRow(row, '配線12000\n插座 @350 共20個\n\n燈具另計')
    expect(split.rows.map(shownRow)).toEqual(['[主浴]｜配線｜?12000', '[主浴]｜插座｜20個｜單價350', '[主浴]｜燈具｜沒價錢｜另計'])
    expect(split.remarks).toEqual(['燈具另計'])
    expect(new Set(split.rows.map(({ id }) => id)).size).toBe(3)
    expect(split.rows.every(({ id }) => id >= row.id && id < row.id + 1)).toBe(true)
  })

  it('keeps every line of a split by hand, even without a price', () => {
    const [row] = readCrewQuote('配線12000 插座7000 國際牌').rows
    expect(readSplitRow(row, '配線12000\n插座7000\n國際牌').rows.map(({ name, price, problem }) => [name, price, problem !== ''])).toEqual([['配線', 12_000, false], ['插座', 7000, false], ['國際牌', null, true]])
  })
})

describe('a very long message', () => {
  const longest = 20_000
  const fill = (unit: string) => unit.repeat(Math.ceil(longest / unit.length)).slice(0, longest)

  it.each(['甲、', '1', '1,', '1、', '一', '一萬', '，', ' ', '(', '（、', '總共', '共計總', '謝謝您好', '配線12000 ', '配線12000、', '1x', '1個', '各', '另計', '@', '$', '-', '0912-', '含稅', '算你', '1\t', '各1', '配線：', '優惠', '折', '不含', '不含燈具', '不含燈具 ', '（不含', '不含：\n', '您好', 'Hi ', '設計師 ', '王設計師您好 ', '我是阿明 '])('is read at once when it repeats 「%s」', (unit) => {
    for (const text of [`${fill(unit)}甲`, `配線${fill(unit)}！`, fill(`${unit.repeat(190 / unit.length)}甲\n`)]) {
      const started = performance.now()
      readCrewQuote(text)
      expect(performance.now() - started).toBeLessThan(2500)
    }
  })

  it('lists a line that is too long to be an item instead of dropping it', () => {
    const read = readCrewQuote(`配線12000\n${'甲'.repeat(500)}`)
    expect(read.rows).toHaveLength(1)
    expect(read.others.map(({ kind }) => kind)).toEqual(['note'])
  })
})
