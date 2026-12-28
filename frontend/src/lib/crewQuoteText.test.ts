import { describe, expect, it } from 'vitest'
import { readCrewQuote, rowsTotal, type CrewQuoteHints } from './crewQuoteText.ts'

function shown(text: string, hints?: CrewQuoteHints): string[] {
  return readCrewQuote(text, hints).rows.map((row) => {
    const quantity = row.quantityMilli === null ? '' : `${row.quantityMilli / 1000}`
    return [row.name, `${quantity}${row.unit}`, row.price === null ? '沒價錢' : `${{ unit: '單價', total: '總價', unsure: '?' }[row.kind]}${row.price}`, row.later || (row.declined ? '不做' : ''), row.problem ? '要看' : ''].filter(Boolean).join('｜')
  })
}

describe('one line of a crew quote', () => {
  it.each([
    ['插座 12個 350', '插座｜12個｜?350'],
    ['插座12個350元', '插座｜12個｜?350'],
    ['插座 12個 @350', '插座｜12個｜單價350'],
    ['插座　１２個　＠３５０', '插座｜12個｜單價350'],
    ['插座 350/個 12個', '插座｜12個｜單價350'],
    ['插座一個350，12個', '插座｜12個｜單價350'],
    ['插座 每個350 共12個', '插座｜12個｜單價350'],
    ['插座 12個x350', '插座｜12個｜單價350'],
    ['插座 12個 × 350 = 4,200', '插座｜12個｜單價350'],
    ['插座 350x12', '插座｜12｜單價350'],
    ['插座 350*12個=4200', '插座｜12個｜單價350'],
    ['插座 12 350 4200', '插座｜12｜單價350'],
    ['插座 12個 350 4200', '插座｜12個｜單價350'],
    ['插座 12 350', '插座｜12｜?350'],
    ['插座x3 1050', '插座｜3｜?1050'],
    ['12個插座 4200', '插座｜12個｜?4200'],
    ['1. 插座 12個 共4200', '插座｜12個｜總價4200'],
    ['(2)開關 8處 小計2400元', '開關｜8處｜總價2400'],
    ['① 迴路新增 三處 4500', '迴路新增｜3處｜?4500'],
    ['- 配電箱更換 一式 1.2萬', '配電箱更換｜1式｜單價12000'],
    ['・配電箱更換 1式 一萬二', '配電箱更換｜1式｜單價12000'],
    ['浴室防水 18000', '浴室防水｜?18000'],
    ['浴室防水兩間 一間九千', '浴室防水｜2間｜單價9000'],
    ['浴室防水 2間 共1萬8', '浴室防水｜2間｜總價18000'],
    ['60x60地磚 10坪 每坪2800', '60x60地磚｜10坪｜單價2800'],
    ['30x60壁磚貼工 12.5坪 2600/坪', '30x60壁磚貼工｜12.5坪｜單價2600'],
    ['60x60拋光磚 28000', '60x60拋光磚｜?28000'],
    ['5.5mm電線 3卷 2500元', '5.5mm電線｜3卷｜?2500'],
    ['220V專用迴路 2迴路 3500/迴路', '220V專用迴路｜2迴路｜單價3500'],
    ['3分夾板 10片 650', '3分夾板｜10片｜?650'],
    ['天花板 8坪3千5', '天花板｜8坪｜?3500'],
    ['平釘天花板8坪連工帶料一坪3500', '平釘天花板｜8坪｜單價3500'],
    ['系統高櫃 6尺 6800/尺', '系統高櫃｜6尺｜單價6800'],
    ['馬桶安裝 2組 NT$1,500/組', '馬桶安裝｜2組｜單價1500'],
    ['馬桶安裝 2組 $3,000元', '馬桶安裝｜2組｜?3000'],
    ['垃圾清運 3車 6500/車', '垃圾清運｜3車｜單價6500'],
    ['木地板 12坪 @3,200 38,400', '木地板｜12坪｜單價3200'],
    ['油漆 45坪 單價:850 小計:38,250', '油漆｜45坪｜單價850'],
    ['冷氣排水 2處另計', '冷氣排水｜2處｜沒價錢｜另計'],
    ['窗框填縫 議價', '窗框填縫｜沒價錢｜議價'],
    ['舊管線拆除 不做', '舊管線拆除｜沒價錢｜不做'],
    ['插座 12個', '插座｜12個｜沒價錢'],
    ['插座 5', '插座 5｜沒價錢｜要看'],
    ['插座 12個 3處 1500', '插座 12個｜3處｜?1500｜要看'],
    ['4200元', '?4200｜要看'],
    ['配管 一式4萬5 (含打牆)', '配管 (含打牆)｜1式｜單價45000'],
    ['1/2"不鏽鋼管 20米 @180', '1/2"不鏽鋼管｜20米｜單價180'],
    ['7W崁燈 16盞 280', '7W崁燈｜16盞｜?280'],
    ['5樓搬運費 3000', '5樓搬運費｜?3000'],
    ['插座12個４，２００元', '插座｜12個｜?4200'],
    ['砌磚牆 3坪 5500一坪', '砌磚牆｜3坪｜單價5500'],
    ['點工 2工 3500', '點工｜2工｜?3500'],
    ['鋁門窗 3樘 共 4萬8', '鋁門窗｜3樘｜總價48000'],
    ['陽台落地窗 1樘 38,000（含紗窗）', '陽台落地窗 (含紗窗)｜1樘｜單價38000'],
    ['衛浴拆除 2間 含清運 24000', '衛浴拆除 含清運｜2間｜?24000'],
    ['電燈開關更換 8個(國際牌星光) @450', '電燈開關更換 (國際牌星光)｜8個｜單價450'],
    ['插座 12個 350 5000', '插座 350｜12個｜?5000｜要看'],
    ['弱電箱 免費', '弱電箱｜沒價錢｜免費'],
    ['插座 2個 350.5', '插座 350.5｜2個｜沒價錢'],
  ])('%s', (text, row) => {
    expect(shown(text)).toEqual([row])
  })
})

describe('a whole message', () => {
  it('reads a LINE copy with times and names', () => {
    const text = '2026/12/20（日）\n下午2:05\t阿明\t老闆好\n下午2:06\t阿明\t"插座 12個 @350\n開關 8個 @300"\n下午2:07\t阿明\t以上不含料\n下午2:08\t阿明\t[貼圖]'
    expect(shown(text)).toEqual(['插座｜12個｜單價350', '開關｜8個｜單價300'])
    expect(readCrewQuote(text).withMaterials).toBe(false)
  })

  it('drops the sender when the copy has spaces instead of tabs', () => {
    expect(shown('14:05 阿明 插座 12個 @350\n14:06 阿明 開關 8個 @300')).toEqual(['插座｜12個｜單價350', '開關｜8個｜單價300'])
    expect(shown('14:05 王 師傅 插座 12個 @350', { crewNames: ['王 師傅'] })).toEqual(['插座｜12個｜單價350'])
    expect(shown('阿明：插座 12個 @350', { crewNames: ['阿明'] })).toEqual(['插座｜12個｜單價350'])
  })

  it('splits items written on one line', () => {
    expect(shown('插座12個4200，開關8個2400、配電箱1式12,000')).toEqual(['插座｜12個｜?4200', '開關｜8個｜?2400', '配電箱｜1式｜單價12000'])
  })

  it('joins a name with the numbers written under it', () => {
    expect(shown('浴室防水\n4坪 x 1800\n陽台防水\n2坪 x 1800')).toEqual(['浴室防水｜4坪｜單價1800', '陽台防水｜2坪｜單價1800'])
  })

  it('uses the total to tell unit prices from line totals', () => {
    expect(shown('插座 12個 350\n開關 8個 300\n總共6600')).toEqual(['插座｜12個｜單價350', '開關｜8個｜單價300'])
    expect(shown('插座 12個 4200\n開關 8個 2400\n合計：6,600元')).toEqual(['插座｜12個｜總價4200', '開關｜8個｜總價2400'])
    expect(shown('開關 10個 300\n排水管 1萬8\n總共21000')).toEqual(['開關｜10個｜單價300', '排水管｜總價18000'])
    expect(shown('排水管 1萬8\n配管 2萬\n總共38000')).toEqual(['排水管｜總價18000', '配管｜總價20000'])
    expect(shown('插座 12個 4200\n開關 8個 2400\n合計 7000')).toEqual(['插座｜12個｜?4200', '開關｜8個｜?2400'])
  })

  it('keeps discount, tax and total apart from the items', () => {
    const read = readCrewQuote('水電\n插座 12個 @350\n開關 8個 @300\n折讓 -600\n稅 300\n總計 6,300')
    expect([rowsTotal(read.rows), read.discount, read.tax, read.total]).toEqual([6600, 600, 300, 6300])
    expect(read.rows).toHaveLength(2)
  })

  it.each([
    ['全部算你5萬就好', 50_000], ['總共五萬二', 52_000], ['以上共 52,000 元', 52_000], ['統包 12萬', 120_000], ['去尾數算5萬', 50_000], ['含稅總計 105,000', 105_000], ['全部連工帶料8萬5', 85_000], ['＝總價：３６，０００元', 36_000],
  ])('reads %s as the total', (text, total) => {
    const read = readCrewQuote(text)
    expect([read.total, read.rows]).toEqual([total, []])
  })

  it('reads whether materials are included', () => {
    expect(readCrewQuote('全部連工帶料8萬5').withMaterials).toBe(true)
    expect(readCrewQuote('插座 1個 350\n料另計').withMaterials).toBe(false)
    expect(readCrewQuote('插座 1個 350\n磁磚業主自備\n五金含料').withMaterials).toBeNull()
    expect(readCrewQuote('插座 1個 350').withMaterials).toBeNull()
  })

  it('keeps what is not an item as the remark, and never drops a line silently', () => {
    const read = readCrewQuote('老闆好，報價如下\n主浴：\n插座 3個 @350\n冷氣排水 另計\n發票另加5%\n工期大概5天\n謝謝')
    expect(read.rows.map(({ name, section, later }) => [name, section, later])).toEqual([['插座', '主浴', ''], ['冷氣排水', '主浴', '另計']])
    expect(read.remark).toBe('冷氣排水 另計\n發票另加5%\n工期大概5天')
    expect(read.others.map(({ text, kind }) => `${kind}:${text}`)).toEqual(['chat:老闆好,報價如下', 'heading:主浴:', 'note:發票另加5%', 'note:工期大概5天', 'chat:謝謝'])
  })

  it('reads a table copied from Excel with the quote table reader', () => {
    const read = readCrewQuote('項次\t項目\t數量\t單位\t單價\t複價\n1\t插座\t12\t個\t350\t4,200\n2\t開關\t8\t個\t300\t2,400\n\t合計\t\t\t\t6,600', { trade: '水電' })
    expect(read.rows.map(({ name, quantityMilli, unit, price, kind }) => [name, quantityMilli, unit, price, kind])).toEqual([['插座', 12_000, '個', 350, 'unit'], ['開關', 8000, '個', 300, 'unit']])
    expect(read.total).toBe(6600)
  })

  it.each(['設計師您好，報價如下：', '老闆娘好', '老闆你好 謝謝您', '好的 收到，再麻煩幫我看一下', '再麻煩了', 'OK 辛苦了！'])('tells small talk from notes: %s', (line) => {
    expect(readCrewQuote(`${line}\n插座 12個 350`).others.map(({ kind }) => kind)).toEqual(['chat'])
  })

  it('answers at once for a long message of repeated greetings', () => {
    for (const words of ['謝謝您好', '老闆好', '設計師好', '再麻煩']) {
      const started = performance.now()
      readCrewQuote(`${words.repeat(40)}甲`)
      expect(performance.now() - started).toBeLessThan(500)
    }
  })

  it('reads nothing from an empty message', () => {
    expect(readCrewQuote(' \n\n')).toMatchObject({ rows: [], others: [], total: null })
  })
})
