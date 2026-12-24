import { type Ref, useState } from 'react'
import type { PortfolioAgreementInput, PortfolioConsent } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { agreedWays, blankAgreement, consentText } from '../../lib/portfolio.ts'

type Props = {
  ref?: Ref<HTMLElement>
  consent: PortfolioConsent
  agreement: PortfolioAgreementInput | null
  onChange: (agreement: PortfolioAgreementInput | null) => void
  onWithdraw?: () => Promise<void>
}

function AgreementFields({ agreement, onChange }: { agreement: PortfolioAgreementInput; onChange: Props['onChange'] }) {
  return (
    <div className="stack">
      <div className="field-row">
        <label className="field">
          <span>誰同意的</span>
          <input className="input" value={agreement.agreedBy} maxLength={40} placeholder="例：王小姐" onChange={(e) => onChange({ ...agreement, agreedBy: e.target.value })} />
        </label>
        <label className="field">
          <span>哪一天</span>
          <input className="input" type="date" value={agreement.agreedOn} max={todayInTaipei()} onChange={(e) => onChange({ ...agreement, agreedOn: e.target.value })} />
        </label>
      </div>
      <div className="chip-row" role="group" aria-label="怎麼同意的">
        {agreedWays.map(({ key, label }) => (
          <button key={key} type="button" className={`chip-link${agreement.agreedHow === key ? ' chip-link--active' : ''}`} aria-pressed={agreement.agreedHow === key} onClick={() => onChange({ ...agreement, agreedHow: key })}>
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Withdraw({ onWithdraw }: { onWithdraw: () => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <button type="button" className="button button--quiet button--small work-consent__withdraw" onClick={() => setAsking(true)}>
        業主收回同意
      </button>
    )
  }
  return (
    <div className="notice notice--warning stack" role="alertdialog" aria-label="業主收回同意">
      <p>這個案件的作品會立刻下架，已傳出去的連結也看不到。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={() => setAsking(false)}>
          取消
        </button>
        <button type="button" className="button button--danger button--small" onClick={() => void onWithdraw().then(() => setAsking(false))}>
          確定下架
        </button>
      </div>
    </div>
  )
}

function ConsentBlock({ ref, consent, agreement, onChange, onWithdraw }: Props) {
  const agreed = consent.state === 'agreed'
  const refused = consent.state === 'declined' || consent.state === 'withdrawn'
  return (
    <section ref={ref} className={`work-consent${agreed ? ' work-consent--agreed' : refused ? ' work-consent--refused' : ''}`} aria-label="業主同意">
      <p className="work-consent__state">{consent.state === 'unknown' && agreement?.agreedBy.trim() ? '這筆同意在發布時記下' : consentText(consent)}</p>
      {agreed && onWithdraw && <Withdraw onWithdraw={onWithdraw} />}
      {refused && !agreement && (
        <button type="button" className="button button--secondary button--small" onClick={() => onChange(blankAgreement())}>
          業主後來同意了
        </button>
      )}
      {!agreed && agreement && <AgreementFields agreement={agreement} onChange={onChange} />}
    </section>
  )
}

export default ConsentBlock
