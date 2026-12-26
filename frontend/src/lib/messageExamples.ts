import type { CrewAssignment } from '../api/types.ts'
import { changeOrderMessage, quoteMessage, selectionMessage } from './clientMessages.ts'
import { quoteReminderMessage } from './clientReminders.ts'
import { crewDateChangeMessage } from './crewDateChange.ts'
import { crewDoneConfirmedMessage } from './crewDoneReview.ts'
import type { Audience } from './messageStyle.ts'
import type { MessageKind } from './myWords.ts'
import { paymentMessage } from './payments.ts'
import { crewMessage } from './schedule.ts'
import { messageWithLink, shareUrl } from './share.ts'
import { addDays } from './dateText.ts'
import { progressMessage } from './progressStage.ts'

export type ExampleKind = MessageKind | 'general'

export const kindNames: Record<Audience, [ExampleKind, string][]> = {
  client: [
    ['general', '一般'],
    ['quote', '傳報價'],
    ['changeOrder', '變更單'],
    ['selection', '選材'],
    ['payment', '請款'],
    ['paymentReminder', '提醒付款'],
    ['waiting', '提醒回覆'],
  ],
  crew: [
    ['general', '一般'],
    ['visit', '通知進場'],
    ['visitChange', '改進場日期'],
  ],
}

const token = 'example'
const home = { name: '信義區王宅', clientName: '王小姐' }

function visitFrom(startsOn: string): CrewAssignment {
  return {
    id: 0, caseId: 0, caseName: home.name, caseAddress: '台北市信義區松仁路 100 號', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '',
    startsOn, endsOn: addDays(startsOn, 2), note: '', sundayWork: false, agreedPay: null, dayRate: null, confirmedAt: null, confirmedBy: '',
    doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, claimedPay: 0,
  }
}

const builders: Record<Audience, (kind: ExampleKind, today: string) => string> = {
  client(kind, today) {
    const installment = { name: '第二期款', amount: 180000, paidAmount: 0 }
    switch (kind) {
      case 'quote':
        return quoteMessage(home, { version: 2, total: 860000, validUntil: addDays(today, 30) })
      case 'changeOrder':
        return changeOrderMessage(home, { number: 1, title: '主臥加兩組插座', total: 6000, replyBy: addDays(today, 3), tax: 0 }, today)
      case 'selection':
        return selectionMessage(home, '客廳地磚', 3)
      case 'payment':
        return paymentMessage(home, { ...installment, dueOn: addDays(today, 7), status: 'requested', requestedAt: null })
      case 'paymentReminder':
        return paymentMessage(home, { ...installment, dueOn: addDays(today, -3), status: 'overdue', requestedAt: `${addDays(today, -10)}T02:00:00Z` })
      case 'waiting':
        return quoteReminderMessage(home, { validUntil: addDays(today, 5), expired: false }, shareUrl(token))
      default:
        return progressMessage(home)
    }
  },
  crew(kind, today) {
    const visit = visitFrom(addDays(today, 7))
    switch (kind) {
      case 'visit':
        return crewMessage(visit, shareUrl(token))
      case 'visitChange':
        return crewDateChangeMessage(visit, { startsOn: addDays(today, 5), endsOn: addDays(today, 7) }, shareUrl(token))
      default:
        return crewDoneConfirmedMessage(visit, shareUrl(token))
    }
  },
}

export function exampleMessage(audience: Audience, kind: ExampleKind, today: string): string {
  return messageWithLink(builders[audience](kind, today), token)
}
