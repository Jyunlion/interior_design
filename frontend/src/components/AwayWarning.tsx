import { api } from '../api/client.ts'
import { awayOn } from '../lib/awayDays.ts'
import { formatDayRange } from '../lib/dateText.ts'
import { useLoaded } from '../lib/useLoaded.ts'

function AwayWarning({ day }: { day: string }) {
  const { value } = useLoaded('away', api.listAwayPeriods)
  const away = awayOn(value, day)
  return away ? (
    <p className="notice notice--warning" role="status">
      {formatDayRange(away.startsOn, away.endsOn)}你不在。
    </p>
  ) : null
}

export default AwayWarning
