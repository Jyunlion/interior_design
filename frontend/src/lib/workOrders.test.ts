import { describe, expect, it } from 'vitest'
import type { CrewWorkOrder, ShareWorkOrderTerms, WorkOrderLine } from '../api/types.ts'
import { crewPayAckPending, payMessageLine, payUnconfirmed } from './crewPay.ts'
import { stagePaymentText } from './stagePayments.ts'
import { blankLine, currentWorkOrders, draftForm, editForm, extraForm, extrasHint, formProblem, formTotal, newWorkOrderPath, orderInput, orderStatus, pendingWorkOrders, workOrderMessage } from './workOrders.ts'
import { paymentText, workOrderChanges } from './workOrderText.ts'

const socket: WorkOrderLine = { name: '雙插座', space: '客廳', unit: '個', quantityMilli: 12_000, unitPrice: 450, sourceKey: 'item:1', changeOrderNumber: 0 }
const removed: WorkOrderLine = { name: '燈具出線', space: '', unit: '個', quantityMilli: -2000, unitPrice: 0, sourceKey: 'change_order:3:0', changeOrderNumber: 1 }

const agreed: CrewWorkOrder = {
  id: 1,
  series: 0,
  version: 1,
  total: 5400,
  createdAt: '2026-12-20T02:00:00Z',
  confirmedAt: '2026-12-20T03:00:00Z',
  confirmedBy: '阿明',
  objection: '',
  objectedBy: '',
  objectedAt: null,
  mode: 'unit',
  lines: [socket],
  lumpSum: 0,
  withMaterials: true,
  startsOn: '2026-12-28',
  endsOn: '2026-12-30',
  payment: 'on_finish',
  paymentNote: '',
  note: '',
}
const waiting: CrewWorkOrder = { ...agreed, id: 2, version: 2, total: 6000, confirmedAt: null, confirmedBy: '' }

describe('work order versions', () => {
  it('shows the latest version of the base and of each extra', () => {
    const extra = { ...waiting, id: 3, series: 1, version: 1 }
    expect(currentWorkOrders([agreed, waiting, extra]).map(({ id }) => id)).toEqual([2, 3])
    expect(pendingWorkOrders([agreed, extra]).map(({ id }) => id)).toEqual([3])
    expect(pendingWorkOrders([agreed])).toEqual([])
  })

  it('says who confirmed and what still waits', () => {
    expect(orderStatus(agreed).text).toBe('✓ 阿明 12/20 確認')
    expect(orderStatus(waiting).text).toBe('改過，等師傅再確認')
    expect(orderStatus({ ...waiting, version: 1 }).text).toBe('師傅還沒確認')
    expect(orderStatus({ ...waiting, objectedAt: '2026-12-21T00:00:00Z' })).toEqual({ text: '師傅說內容不對', tone: 'overdue' })
  })
})

describe('work order form', () => {
  it('keeps the agreed content when edited and points at the version it replaces', () => {
    const { basedOn, extra, lines, lumpSum } = orderInput(editForm(agreed))
    expect({ basedOn, extra, lines, lumpSum }).toEqual({ basedOn: 1, extra: false, lines: [socket], lumpSum: 0 })
  })

  it('drops unit prices from a lump-sum order and the split from a single payment', () => {
    const input = orderInput({ ...editForm(agreed), mode: 'lump', lumpSum: '6.5萬', payment: 'on_finish', paymentNote: '進場 3 成' })
    expect(input.lines[0].unitPrice).toBe(0)
    expect(input.lumpSum).toBe(65_000)
    expect(input.paymentNote).toBe('')
  })

  it('asks about materials until the crew quote says so', () => {
    const draft = { mode: 'lump' as const, lines: [socket], lumpSum: 65_000, withMaterials: false, startsOn: '', endsOn: '', payment: '' as const, paymentNote: '', note: '', materialsKnown: false, quotedAt: '', quoteRemark: '' }
    expect(formProblem(draftForm(draft))?.message).toBe('請選含料或不含料')
    expect(formProblem(draftForm({ ...draft, materialsKnown: true }))).toBeNull()
  })

  it('names the line that still needs something', () => {
    const form = editForm(agreed, [removed])
    expect(formProblem(form)).toEqual({ message: '「燈具出線」請填單價，或改成「一個總價」', line: form.lines[1].key })
    expect(formProblem({ ...form, lines: [blankLine()] })?.message).toContain('還沒填名稱')
    expect(formProblem({ ...form, lines: [] })?.message).toBe('至少要有一個項目')
  })

  it('counts reductions down and only lets an extra go below zero', () => {
    const priced = { ...removed, unitPrice: 700 }
    expect(formTotal(editForm(agreed, [priced]))).toBe(4000)
    const reduction = extraForm(agreed, [priced])
    expect(formTotal(reduction)).toBe(-1400)
    expect(formProblem(reduction)).toBeNull()
    expect(orderInput(reduction).lines[0].quantityMilli).toBe(-2000)
    expect(formProblem({ ...reduction, extra: false })?.message).toBe('合計要大於 0')
  })

  it('needs the split written and the dates in order', () => {
    expect(formProblem({ ...editForm(agreed), payment: 'installments' })?.message).toBe('請填各期幾 %，或寫怎麼付')
    expect(formProblem({ ...editForm(agreed), endsOn: '2026-12-01' })?.message).toContain('完成日')
  })
})

describe('work order wording', () => {
  const terms = (order: CrewWorkOrder): ShareWorkOrderTerms => order

  it('lists every difference for the crew to confirm again', () => {
    const after = { ...waiting, total: 5500, lines: [{ ...socket, quantityMilli: 10_000, unitPrice: 480 }, { ...removed, quantityMilli: 1000, unitPrice: 700 }], withMaterials: false, endsOn: '2026-12-31', payment: 'installments' as const, paymentNote: '進場 3 成', note: '清運另計' }
    expect(workOrderChanges(terms(agreed), terms(after))).toEqual([
      '合計：NT$ 5,400 改成 NT$ 5,500',
      '客廳・雙插座：12 個 改成 10 個',
      '客廳・雙插座單價：NT$ 450 改成 NT$ 480',
      '新增：燈具出線 1 個',
      '材料：含料 改成 不含料',
      '日期：12/28–12/30 改成 12/28–12/31',
      '付款：完工一次付 改成 分次付：進場 3 成',
      '備註有改',
    ])
    expect(workOrderChanges(terms(after), terms({ ...after, lines: after.lines.slice(0, 1) }))).toEqual(['拿掉：燈具出線 1 個'])
  })

  it('names what a change order still has to add or take off', () => {
    expect(extrasHint([{ ...removed, quantityMilli: 2000 }])).toEqual({ title: '這項追加還沒加進發包單', lines: ['燈具出線 2 個（變更單 #1）'] })
    expect(extrasHint([removed])).toEqual({ title: '這項減作還沒從發包單扣掉', lines: ['減作 燈具出線 2 個（變更單 #1）'] })
    expect(extrasHint([removed, socket]).title).toBe('這 2 項追加還沒加進發包單')
  })

  it('asks for the work order in LINE instead of the bare amount', () => {
    const crew = { agreedPay: 5400, dayRate: null, payAck: { at: '2026-12-20T03:00:00Z', by: '阿明', amount: 5400 }, workOrders: [agreed, waiting] }
    expect(payUnconfirmed(crew)).toBe(true)
    expect(payMessageLine(crew)).toBe('發包單 NT$ 6,000（含料），沒問題請在連結按「發包單我確認」')
    expect(payUnconfirmed({ ...crew, workOrders: [agreed] })).toBe(false)
    expect(payMessageLine({ ...crew, workOrders: [agreed] })).toBe('工錢：NT$ 5,400（已講好）')
    expect(workOrderMessage({ caseName: '林宅', trade: '水電', crewName: '阿明' }, [{ ...waiting, series: 1, total: -1400 }], 'https://x/s/1')).toBe(
      '阿明師傅您好，林宅 水電的減作發包單 -NT$ 1,400（含料），沒問題請在連結按「發包單我確認」，哪裡不對也可以在連結裡說。\nhttps://x/s/1',
    )
  })

  it('tells the crew when the order was changed after they said what was wrong', () => {
    const answered = { ...waiting, version: 1, asked: { objection: '少算清運', objectedBy: '阿明', objectedAt: '2026-12-21T00:00:00Z', before: agreed } }
    expect(payMessageLine({ agreedPay: null, dayRate: null, workOrders: [answered] })).toBe('改過的發包單 NT$ 6,000（含料），沒問題請在連結按「發包單我確認」')
    expect(orderStatus(answered)).toEqual({ text: '照師傅說的改了，等他確認', tone: 'muted' })
  })

  it('stops asking the crew once they confirmed or said what is wrong', () => {
    const shared = { ...waiting, extra: false, asked: undefined }
    expect(crewPayAckPending({ pay: null, workOrders: [shared] })).toBe(true)
    expect(crewPayAckPending({ pay: null, workOrders: [{ ...shared, objectedAt: '2026-12-21T00:00:00Z' }] })).toBe(false)
    expect(crewPayAckPending({ pay: null, workOrders: [{ ...shared, confirmedAt: '2026-12-21T00:00:00Z' }] })).toBe(false)
  })

  it('opens the schedule for the crew whose price was chosen', () => {
    expect(newWorkOrderPath(7, '水電', '阿明')).toBe('/cases/7?tab=schedule&orderCrew=%E9%98%BF%E6%98%8E&orderTrade=%E6%B0%B4%E9%9B%BB')
  })
})

describe('pay stages on the form', () => {
  const form = { ...editForm(agreed), payment: 'installments' as const }
  const percents = (entry: string, finish: string, acceptance = '') => ({ ...form, percents: { entry, finish, acceptance } })

  it('needs whole percentages that add up to everything', () => {
    expect(formProblem(percents('30', '60'))?.message).toBe('各期加起來要 100%，現在是 90%')
    expect(formProblem(percents('30', 'x'))?.message).toBe('每期請填 1 到 100 的整數')
    expect(formProblem(percents('30', '70'))).toBeNull()
    expect(formProblem({ ...form, paymentNote: '配管做完付 4 成' })).toBeNull()
  })

  it('sends only the filled stages, and none for a single payment', () => {
    expect(orderInput(percents('30', '0', '70')).payStages).toEqual([{ at: 'entry', percent: 30 }, { at: 'acceptance', percent: 70 }])
    expect(orderInput({ ...percents('30', '70'), payment: 'on_finish' })).not.toHaveProperty('payStages')
  })

  it('reads them back and writes them out', () => {
    const payStages = [{ at: 'entry' as const, percent: 30 }, { at: 'finish' as const, percent: 70 }]
    expect(editForm({ ...agreed, payStages }).percents).toEqual({ entry: '30', finish: '70', acceptance: '' })
    expect(paymentText({ payment: 'installments', paymentNote: '', payStages })).toBe('分次付：進場 30%、完工 70%')
    expect(stagePaymentText({ payment: 'installments', paymentNote: '匯款', payStages, total: 101_675 }).replaceAll('\u00a0', ' ')).toBe('分次付\n進場 30%：NT$ 30,503\n完工 70%：NT$ 71,172\n匯款')
    expect(stagePaymentText({ payment: 'installments', paymentNote: '進場 3 成', total: 100 })).toBe('')
    expect(paymentText({ payment: 'installments', paymentNote: '匯款', payStages })).toBe('分次付：進場 30%、完工 70%（匯款）')
    expect(paymentText({ payment: 'installments', paymentNote: '進場 3 成、完工 7 成' })).toBe('分次付：進場 3 成、完工 7 成')
  })
})
