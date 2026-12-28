import { type Clash, clashSites, daysText } from '../../lib/scheduleBoard.ts'

function ClashLines({ clashes, caseId }: { clashes: Clash[]; caseId: number }) {
  return clashes.map((clash) => (
    <p key={`${clash.crews.map(({ id }) => id).join('-')}-${clash.days[0]}`} className="notice notice--danger">
      撞期：{daysText(clash.days)}也排在{clashSites(clash, caseId)}
    </p>
  ))
}

export default ClashLines
