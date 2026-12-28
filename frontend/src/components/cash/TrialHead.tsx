import Money from '../Money.tsx'

function TrialHead({ opening }: { opening: number | null }) {
  return (
    <div className="trial-head">
      <h2>試算中</h2>
      <span className="muted">不會改到紀錄</span>
      {opening !== null && (
        <span>
          今天帳上約 <Money amount={opening} />
        </span>
      )}
    </div>
  )
}

export default TrialHead
