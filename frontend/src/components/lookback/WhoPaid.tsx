import type { CSSProperties } from 'react'
import type { CaseLookback } from '../../api/caseLookback.ts'
import { overQuoteTrades } from '../../lib/caseLookback.ts'
import { unbrokenMoney } from '../../lib/format.ts'

function WhoPaid({ lookback }: { lookback: CaseLookback }) {
  const { recovered, absorbed, saved } = lookback
  const extra = recovered + absorbed
  if (extra <= 0) {
    return null
  }
  return (
    <section className="who-paid" aria-label="多花的錢誰付">
      <h2>
        {overQuoteTrades(lookback)} 個工種超過原本報價 {unbrokenMoney(extra)}
      </h2>
      <span className="who-paid__bar" style={{ '--recovered': `${(recovered / extra) * 100}%` } as CSSProperties} aria-hidden="true">
        {recovered > 0 && <span className="who-paid__recovered" />}
        {absorbed > 0 && <span className="who-paid__absorbed" />}
      </span>
      <dl className="who-paid__parts">
        <div>
          <dt>業主，用變更單</dt>
          <dd>{unbrokenMoney(recovered)}</dd>
        </div>
        <div>
          <dt>自己吸收</dt>
          <dd>{unbrokenMoney(absorbed)}</dd>
        </div>
      </dl>
      {saved > 0 && <p className="muted">其他工種省下 {unbrokenMoney(saved)}，{saved >= absorbed ? '補得回來。' : '補回一部分。'}</p>}
    </section>
  )
}

export default WhoPaid
