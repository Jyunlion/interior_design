import type { ShareOtherDue } from '../../api/types.ts'
import { formatDay } from '../../lib/schedule.ts'
import Money from '../Money.tsx'
import '../../styles/other-due.css'

type Props = { other: ShareOtherDue; paid: boolean }

function OtherDue({ other, paid }: Props) {
  return (
    <section className="other-due stack" aria-labelledby="other-due-title">
      <h3 id="other-due-title">{paid ? '其他已請款、還沒付的' : '另外還有已請款、還沒付的'}</h3>
      <ul className="group">
        {other.lines.map((line, index) => (
          <li key={`${line.name}-${index}`} className="group__item other-due__line">
            <span className="group__main">
              <span>{line.name}</span>
              <span className="muted">付款期限 {formatDay(line.dueOn)}</span>
            </span>
            <Money amount={line.amount} />
          </li>
        ))}
      </ul>
      <p className="other-due__total">
        <strong>{paid ? '共要付' : '連同這次，共要付'}</strong>
        <Money amount={other.total} />
      </p>
      <p className="hint">每一筆都有自己的請款連結，可以分開付。</p>
    </section>
  )
}

export default OtherDue
