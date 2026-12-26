import type { CrewAssignment } from '../api/types.ts'

type Visit = Pick<CrewAssignment, 'crewName' | 'confirmedAt' | 'doneAt' | 'reschedule' | 'endsOn'> & { calledOffAt?: string | null }

export function waitsForPhoneConfirm({ crewName, confirmedAt, doneAt, reschedule, endsOn, calledOffAt }: Visit, today: string): boolean {
  return crewName !== '' && confirmedAt === null && doneAt === null && !reschedule && !calledOffAt && endsOn >= today
}

export function confirmedText({ confirmedAt, confirmedByPhone }: Pick<CrewAssignment, 'confirmedAt' | 'confirmedByPhone'>): string {
  return confirmedAt === null ? '' : confirmedByPhone ? '電話確認' : '師傅已確認'
}
