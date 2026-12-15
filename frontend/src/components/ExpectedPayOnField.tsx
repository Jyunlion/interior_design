type Props = { value: string; spentOn: string; onChange: (value: string) => void }

function ExpectedPayOnField({ value, spentOn, onChange }: Props) {
  return (
    <label className="field">
      <span>預計付款日（選填）</span>
      <input className="input" type="date" min={spentOn || undefined} value={value} onChange={(e) => onChange(e.target.value)} />
      <span className="hint">師傅的對帳單會顯示「預計哪天匯款」</span>
    </label>
  )
}

export default ExpectedPayOnField
