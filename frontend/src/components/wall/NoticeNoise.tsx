import type { NeighborNoticeNoise, NoisyTrade } from '../../api/types.ts'
import { dayChoices } from '../../lib/neighborNotice.ts'

type Props = { noise: NoisyTrade[]; onChange: (choice: NeighborNoticeNoise) => void }

function NoiseRow({ noisy, onChange }: { noisy: NoisyTrade; onChange: Props['onChange'] }) {
  const { key, trade, on, days, workDays } = noisy
  return (
    <li className="notice-noise">
      <label className="wall-tick">
        <input type="checkbox" checked={on} onChange={() => onChange({ trade: key, on: !on, days })} />
        <span>{trade}</span>
      </label>
      {on && workDays > 1 && (
        <select className="input" aria-label={`${trade}吵幾天`} value={days < workDays ? days : 0} onChange={(event) => onChange({ trade: key, on, days: Number(event.target.value) })}>
          <option value={0}>全部 {workDays} 天</option>
          {dayChoices(noisy).map((count) => (
            <option key={count} value={count}>
              前 {count} 天
            </option>
          ))}
        </select>
      )}
    </li>
  )
}

function NoticeNoise({ noise, onChange }: Props) {
  return (
    <section className="wall-options__part">
      <h2>哪些工種會吵</h2>
      <p className="hint">先勾了拆除、打鑿、切割類的，水電算前 3 天打牆。業主的進度連結也照這裡寫「這幾天比較吵」。</p>
      <ul className="wall-ticks">
        {noise.map((noisy) => (
          <NoiseRow key={noisy.key} noisy={noisy} onChange={onChange} />
        ))}
      </ul>
    </section>
  )
}

export default NoticeNoise
