import { describe, expect, it } from 'vitest'
import type { ClientTodo, CrewAssignment, SiteLog } from '../api/types.ts'
import { comingUp, logsThisWeek, todoSection, weeklyReport } from './weeklyReport.ts'

const today = '2026-12-10'

function log(id: number, logDate: string, summary: string, concealedWork = false): SiteLog {
  return { id, caseId: 1, logDate, summary, concealedWork, photoIds: [], createdAt: '' }
}

function assignment(id: number, trade: string, startsOn: string, endsOn: string): CrewAssignment {
  return { id, caseId: 1, caseName: '王宅', caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0 }
}

describe('logsThisWeek', () => {
  it('keeps the last seven days in date order', () => {
    const logs = [log(3, '2026-12-10', 'c'), log(1, '2026-12-03', 'old'), log(2, '2026-12-04', 'a')]
    expect(logsThisWeek(logs, today).map((l) => l.id)).toEqual([2, 3])
  })

  it('leaves out photos copied from the client intake', () => {
    const copied = { ...log(1, '2026-12-09', '新客需求調查附的現況照片（2 張）'), fromIntake: true }
    expect(logsThisWeek([copied], today)).toEqual([])
    expect(weeklyReport({ name: '王宅', clientName: '' }, [copied], [], today)).toContain('・本週沒有施工')
  })
})

describe('comingUp', () => {
  it('keeps work that continues after today and starts within a week', () => {
    const list = [
      assignment(1, '拆除', '2026-12-01', '2026-12-10'),
      assignment(2, '水電', '2026-12-08', '2026-12-12'),
      assignment(3, '木作', '2026-12-17', '2026-12-24'),
      assignment(4, '油漆', '2026-12-18', '2026-12-20'),
    ]
    expect(comingUp(list, today).map((a) => a.id)).toEqual([2, 3])
  })
})

describe('weeklyReport', () => {
  it('writes the week of logs and the coming work', () => {
    const logs = [log(1, '2026-12-08', '拆除完成\n 清運 2 車 '), log(2, '2026-12-09', '水電配管', true)]
    const list = [assignment(1, '水電', '2026-12-08', '2026-12-12'), assignment(2, '木作', '2026-12-14', '2026-12-20')]
    expect(weeklyReport({ name: '王宅', clientName: '王先生' }, logs, list, today)).toBe(
      [
        '王先生您好，「王宅」本週（12/4（五）～12/10（四））施工進度：',
        '・12/8（二） 拆除完成；清運 2 車',
        '・12/9（三） 水電配管（隱蔽工程已拍照留存）',
        '',
        '接下來一週預定：',
        '・12/11（五）～12/12（六） 水電',
        '・12/14（一）～12/20（日） 木作',
        '',
        '有問題隨時跟我說，謝謝！',
      ].join('\n'),
    )
  })

  it('counts this week\'s stop days by reason', () => {
    const logs = [
      { ...log(1, '2026-12-08', '今日停工（天候）'), stopReason: 'weather' as const },
      { ...log(2, '2026-12-09', '今日停工（缺料）'), stopReason: 'material' as const },
      { ...log(3, '2026-12-09', '補記'), stopReason: 'weather' as const },
      { ...log(4, '2026-12-01', '上週'), stopReason: 'weather' as const },
    ]
    const text = weeklyReport({ name: '王宅', clientName: '' }, logs, [], today)
    expect(text).toContain('・12/9（三） 補記\n本週停工 2 天（天候 2）\n')
    expect(weeklyReport({ name: '王宅', clientName: '' }, [log(5, '2026-12-08', '泥作')], [], today)).not.toContain('停工')
  })

  it('says when nothing happened this week', () => {
    expect(weeklyReport({ name: '王宅', clientName: '' }, [], [], today)).toBe(
      ['您好，「王宅」本週（12/4（五）～12/10（四））施工進度：', '・本週沒有施工', '', '有問題隨時跟我說，謝謝！'].join('\n'),
    )
  })

  it('adds the current stage and percentage after this week\'s logs', () => {
    const stage = {
      phase: 'working' as const,
      current: [{ trade: '水電', startsOn: '2026-12-08', endsOn: '2026-12-12' }],
      next: [{ trade: '木作', startsOn: '2026-12-14', endsOn: '2026-12-20' }],
      percent: 35,
    }
    const report = weeklyReport({ name: '王宅', clientName: '', stage }, [], [], today)
    expect(report).toContain('・本週沒有施工\n\n目前：水電進行中・下一步：木作 12/14・約 35%\n\n有問題')
    expect(weeklyReport({ name: '王宅', clientName: '', stage: null }, [], [], today)).not.toContain('目前')
  })

  it('mentions the planned finish date until it passes or the client accepts', () => {
    const report = (c: { finishOn: string; acceptedAt?: string | null }) => weeklyReport({ name: '王宅', clientName: '', ...c }, [], [], today)
    expect(report({ finishOn: '2027-02-28' })).toContain('\n\n預計 2027/2/28 完工。\n\n有問題隨時跟我說')
    expect(report({ finishOn: '2026-12-01' })).not.toContain('完工')
    expect(report({ finishOn: '2027-02-28', acceptedAt: '2026-12-09T02:00:00Z' })).not.toContain('完工')
  })
})

function todo(kind: ClientTodo['kind'], title: string, extra: Partial<ClientTodo> = {}): ClientTodo {
  return { kind, title, overdue: false, ...extra }
}

describe('todoSection', () => {
  it('words each kind of open item for the client', () => {
    const todos = [
      todo('quote', '報價單 第 2 版', { amount: 500000 }),
      todo('change_order', '#2 追加插座', { amount: 3000, dueOn: '2026-12-15' }),
      todo('payment', '第 2 期', { label: '工程款（第 2 期）', amount: 300000, dueOn: '2026-12-08', overdue: true }),
      todo('selections', '選材確認', { count: 2 }),
      todo('meeting', '2026-12-01 廚房討論'),
    ]
    expect(todoSection(todos)).toEqual([
      '待您處理（5 項）：',
      '・報價單 第 2 版 NT$ 500,000，請確認',
      '・變更單 #2 追加插座，請於 12/15（二）前回覆',
      '・工程款（第 2 期） NT$ 300,000（付款期限 12/8（二）已過）',
      '・選材確認（2 項待選）',
      '・會議紀錄 2026-12-01 廚房討論，請確認',
    ])
  })

  it('asks only for what a transfer report leaves unpaid', () => {
    expect(todoSection([todo('payment', '第 1 期', { amount: 98700, dueOn: '2026-12-18', transferReported: true, reportedAmount: 50000 })])).toEqual([
      '待您處理（1 項）：',
      '・第 1 期 尚差 NT$ 48,700（已回報匯款 NT$ 50,000 等待確認），請於 12/18（五）前付款',
    ])
    expect(todoSection([todo('payment', '第 1 期', { amount: 98700, dueOn: '2026-12-18', transferReported: true, reportedAmount: 98700 })])).toEqual([
      '待您處理（1 項）：',
      '・第 1 期 已回報匯款 NT$ 98,700，等待設計師確認',
    ])
  })

  it('lists a designer task with its deadline', () => {
    expect(todoSection([todo('task', '請挑選浴室磁磚花色', { dueOn: '2026-12-18' })])).toEqual(['待您處理（1 項）：', '・請挑選浴室磁磚花色，請於 12/18（五）前完成'])
  })

  it('caps the list and counts the rest', () => {
    const todos = [1, 2, 3, 4, 5, 6].map((n) => todo('design_fee', `設計費第 ${n} 期`, { amount: 10000 }))
    const lines = todoSection(todos)
    expect(lines).toHaveLength(6)
    expect(lines[0]).toBe('待您處理（6 項）：')
    expect(lines[4]).toBe('・設計費第 4 期 NT$ 10,000')
    expect(lines[5]).toBe('・…等 6 項')
    expect(todoSection([todo('acceptance', '完工驗收簽名')])).toEqual(['待您處理（1 項）：', '・完工驗收簽名'])
    expect(todoSection([todo('settlement', '結算單 第 2 版', { amount: 40000 })])).toEqual(['待您處理（1 項）：', '・結算單 第 2 版 NT$ 40,000，請確認'])
    expect(todoSection([])).toEqual([])
  })
})

describe('weeklyReport with client items', () => {
  it('lists open items before the sign-off and points to the progress link', () => {
    const report = weeklyReport({ name: '王宅', clientName: '' }, [], [], today, {
      todos: [todo('change_order', '#2 追加插座', { dueOn: '2026-12-15' })],
      progressUrl: 'https://example.com/s/abc',
    })
    expect(report).toContain(
      ['・本週沒有施工', '', '待您處理（1 項）：', '・變更單 #2 追加插座，請於 12/15（二）前回覆', '請點連結查看與確認：https://example.com/s/abc', '', '有問題隨時跟我說，謝謝！'].join('\n'),
    )
  })

  it('keeps the order of the progress link: today first, then what is late, then the rest', () => {
    const report = weeklyReport({ name: '王宅', clientName: '' }, [], [], today, {
      todos: [
        todo('meeting', '廚房討論'),
        todo('payment', '第 1 期', { amount: 100, dueOn: '2026-12-01', overdue: true, transferReported: true, reportedAmount: 100 }),
        todo('payment', '第 2 期', { amount: 300, dueOn: '2026-12-05', overdue: true }),
        todo('task', '開門給水電師傅', { dueOn: today }),
      ],
    })
    expect(report.split('\n').filter((line) => /期|師傅|討論/.test(line)).map((line) => line.slice(1, 5))).toEqual(['開門給水', '第 2 ', '會議紀錄', '第 1 '])
  })

  it('still shares the progress link when nothing is waiting on the client', () => {
    const report = weeklyReport({ name: '王宅', clientName: '' }, [], [], today, { todos: [], progressUrl: 'https://example.com/s/abc' })
    expect(report).toContain('\n\n完整進度與照片：https://example.com/s/abc\n\n有問題')
  })
})

describe('todoSection with the feedback request', () => {
  it('lists the feedback request as a gentle line without a deadline', () => {
    expect(todoSection([{ kind: 'feedback', title: '完工回饋', overdue: false }])).toEqual(['待您處理（1 項）：', '・完工回饋（有空時留下評分與幾句話）'])
  })
})

describe('todoSection with the handover list', () => {
  it('asks the client to tick and sign the handover list', () => {
    expect(todoSection([{ kind: 'handover', title: '交屋點交簽收', overdue: false, count: 2 }])).toEqual(['待您處理（1 項）：', '・交屋點交：逐項確認收到後簽名'])
  })
})
