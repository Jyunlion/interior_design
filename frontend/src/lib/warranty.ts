import type { Case, Warranty } from '../api/types.ts'

export function warrantyVisitMessage(caseData: Pick<Case, 'name' | 'clientName'>, warranty: Warranty): string {
  const greeting = caseData.clientName ? `${caseData.clientName}您好` : '您好'
  return `${greeting}，「${caseData.name}」的保固將在 ${warranty.endsOn.replaceAll('-', '/')} 到期。想跟您約個時間回訪，看看有沒有需要保固維修的地方，請回覆您方便的日期與時段，謝謝！`
}
