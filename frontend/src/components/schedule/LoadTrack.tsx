import { barOf, placeOf, type LoadRow, type Month, type Span } from '../../lib/halfYear.ts'

const percent = (share: number) => `${Math.round(share * 10000) / 100}%`

function LoadBar({ span, stage, months }: { span: Span | null; stage: 'design' | 'build'; months: Month[] }) {
  const bar = span && barOf(span, months)
  if (!bar) {
    return null
  }
  const names = ['half-year__bar', `half-year__bar--${stage}`, !span.sure && 'half-year__bar--guess', bar.startsBefore && 'half-year__bar--from-before', bar.endsAfter && 'half-year__bar--goes-on']
  return <span className={names.filter(Boolean).join(' ')} style={{ left: percent(bar.left), width: percent(bar.width) }} />
}

function LoadTrack({ row, months, today }: { row: LoadRow; months: Month[]; today: string }) {
  return (
    <span className="half-year__track" aria-hidden="true">
      <LoadBar span={row.design} stage="design" months={months} />
      <LoadBar span={row.build} stage="build" months={months} />
      <span className="half-year__today" style={{ left: percent(placeOf(today, months)) }} />
    </span>
  )
}

export default LoadTrack
