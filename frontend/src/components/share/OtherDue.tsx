import type { ShareOtherDue } from '../../api/types.ts'
import { formatDay } from '../../lib/schedule.ts'
import Money from '../Money.tsx'
import '../../styles/other-due.css'

export type ThisBill = 'due' | 'partly-reported' | 'done'

type Props = { other: ShareOtherDue; thisBill: ThisBill; canReport: boolean }

const totalLabels: Record<ThisBill, string> = { due: '連同這次，共要付', 'partly-reported': '連同這次剩下的，共要付', done: '共要付' }

function OtherDue({ other, thisBill, canReport }: Props) {
  return (
    <section className="other-due stack" aria-labelledby="other-due-title">
      <h3 id="other-due-title">{thisBill === 'done' ? '其他已請款、還沒付的' : '另外還有已請款、還沒付的'}</h3>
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
        <strong>{totalLabels[thisBill]}</strong>
        <Money amount={other.total} />
      </p>
      <p className="hint">{thisBill !== 'done' && canReport ? '可以一次匯，在這裡回報一次就好；也可以分開付。' : '每一筆都有自己的請款連結。'}</p>
    </section>
  )
}

export default OtherDue
