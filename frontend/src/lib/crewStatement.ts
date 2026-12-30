import type { CrewStatementShare } from '../api/types.ts'
import { crewClaimsTotal } from './crewClaims.ts'
import { monthDay } from './dateText.ts'
import { formatDate } from './format.ts'

type Statement = CrewStatementShare['statement']

export type StatementState = 'returned' | 'pending' | 'unpaid' | 'paid' | 'resent'
export type StatementLine = { caseName: string; about: string; amount: number; when: string; facts: string[]; returnReason: string }
export type StatementGroup = { state: StatementState; title: string; lines: StatementLine[]; total: number }

export const statementTapeStates = ['paid', 'unpaid', 'pending'] as const

const titles: Record<StatementState, string> = {
  returned: '退回，要您修改',
  pending: '核對中',
  unpaid: '未付',
  paid: '已付',
  resent: '退回過，您已重送',
}

type DatedLine = StatementLine & { day: string }

function claimLines(claims: Statement['claims']): StatementLine[] {
  return claims.map((claim) => ({
    caseName: claim.caseName,
    about: claim.description,
    amount: claim.amount,
    when: '',
    facts: [`請款 ${formatDate(claim.claimedOn)}`],
    returnReason: claim.returnReason,
  }))
}

function entryLines(statement: Statement, paid: boolean): DatedLine[] {
  return statement.cases.flatMap(({ caseName, entries }) =>
    entries
      .filter((entry) => entry.paid === paid)
      .map((entry) => {
        const { dueOn = '', paidOn } = entry
        const settled = paid ? paidOn && `已付 ${formatDate(paidOn)}` : dueOn && `預計 ${formatDate(dueOn)} 匯款`
        return {
          caseName,
          about: entry.note || entry.trade || '款項',
          amount: entry.amount,
          when: paid ? monthDay(paidOn || entry.spentOn) : dueOn && `預計 ${monthDay(dueOn)}`,
          facts: [entry.note && entry.trade, settled, `記帳 ${formatDate(entry.spentOn)}`, entry.claimedOn && `您的請款 ${formatDate(entry.claimedOn)}`].filter(Boolean),
          returnReason: '',
          day: paid ? paidOn || entry.spentOn : dueOn || '9999',
        }
      }),
  )
}

export function statementGroups(statement: Statement): StatementGroup[] {
  const { claims } = statement
  const lines: Record<StatementState, StatementLine[]> = {
    returned: claimLines(claims.filter((claim) => claim.status === 'returned' && !claim.resubmitted)),
    pending: claimLines(claims.filter((claim) => claim.status === 'pending')),
    unpaid: entryLines(statement, false).sort((a, b) => a.day.localeCompare(b.day)),
    paid: entryLines(statement, true).sort((a, b) => b.day.localeCompare(a.day)),
    resent: claimLines(claims.filter((claim) => claim.status === 'returned' && claim.resubmitted)),
  }
  return (Object.keys(lines) as StatementState[])
    .filter((state) => lines[state].length > 0)
    .map((state) => ({ state, title: titles[state], lines: lines[state], total: crewClaimsTotal(lines[state]) }))
}
