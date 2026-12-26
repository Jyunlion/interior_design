import { formatMoney } from '../../lib/format.ts'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'

type Props = { discount: string; original: number; fit: number | null; targetText: string; taxed: boolean; onChange: (discount: string | null) => void }

function TrialDiscount({ discount, original, fit, targetText, taxed, onChange }: Props) {
  const untaxed = taxed ? '未稅' : ''
  return (
    <section className="trial-discount" aria-label="折讓">
      <h2>最後才用折讓</h2>
      {fit !== null && (
        <button type="button" className="button button--secondary button--block" onClick={() => onChange(String(fit))}>
          折讓 {formatMoney(fit)}{taxed && '（未稅）'}，剛好 {targetText}
        </button>
      )}
      <MoneyField label={original > 0 ? `折讓（${untaxed && `${untaxed}，`}原本 ${formatMoney(original)}）` : `折讓${untaxed && `（${untaxed}）`}`} value={discount} onChange={(text) => onChange(text)}>
        <MoneyReading text={discount} />
      </MoneyField>
    </section>
  )
}

export default TrialDiscount
