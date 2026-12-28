import type { CaseCrewAssignment } from '../../api/types.ts'
import { photosOf, untilText, type VisitGroup } from '../../lib/siteVisits.ts'

type Props = { group: VisitGroup; visits: CaseCrewAssignment[]; today: string; restReason: string; open: boolean; idle: boolean; onToggle: () => void }

function VisitHead({ group, visits, today, restReason, open, idle, onToggle }: Props) {
  if (visits.length === 0) {
    return group === 'now' && idle ? <li className="visits__head muted">今天沒有人在場</li> : null
  }
  const count = `${visits.length} 組`
  switch (group) {
    case 'now':
      return <Title text="今天在場" note={visits.length > 1 ? count : ''} />
    case 'resting':
      return <Title text="今天不能施工" note={[restReason, visits.length > 1 && count].filter(Boolean).join('・')} />
    case 'closing':
      return <Title text="等收尾" note={count} />
    case 'coming':
      return <Title text="接著來" note={`${count}・${visits[0].trade} ${untilText(visits[0].startsOn, today)}`} />
    case 'finished': {
      const photos = visits.reduce((total, visit) => total + photosOf(visit), 0)
      return (
        <li className="visits__head">
          <h3>
            <button type="button" aria-expanded={open} onClick={onToggle}>
              做完了
              <span className="muted">
                {count}
                {photos > 0 && `・${photos} 張照片`}
                <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
              </span>
            </button>
          </h3>
        </li>
      )
    }
  }
}

function Title({ text, note }: { text: string; note: string }) {
  return (
    <li className="visits__head">
      <h3 className="section-title">
        {text} {note && <span className="muted">{note}</span>}
      </h3>
    </li>
  )
}

export default VisitHead
