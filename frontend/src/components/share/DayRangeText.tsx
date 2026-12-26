import { formatDayRange } from '../../lib/dateText.ts'

function DayRangeText({ startsOn, endsOn }: { startsOn: string; endsOn: string }) {
  return (
    <>
      {formatDayRange(startsOn, endsOn)
        .split('～')
        .map((part, index) => (
          <span key={part}>
            {index > 0 && '～'}
            <span className="no-break">{part}</span>
          </span>
        ))}
    </>
  )
}

export default DayRangeText
