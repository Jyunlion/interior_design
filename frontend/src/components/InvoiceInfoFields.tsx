import type { InvoiceBuyerType, InvoiceInfoInput } from '../api/types.ts'
import { onlyDigits } from '../lib/format.ts'
import { buyerTypeLabels } from '../lib/invoiceInfo.ts'

type Props = { value: InvoiceInfoInput; onChange: (value: InvoiceInfoInput) => void; types: InvoiceBuyerType[]; personPlaceholder?: string }

function InvoiceInfoFields({ value, onChange, types, personPlaceholder }: Props) {
  const set = (patch: Partial<InvoiceInfoInput>) => onChange({ ...value, ...patch })
  return (
    <>
      <div className="segmented segmented--4" role="group" aria-label="發票開給">
        {types.map((type) => (
          <button
            key={type || 'none'}
            type="button"
            className={`segmented__option${value.buyerType === type ? ' segmented__option--active' : ''}`}
            aria-pressed={value.buyerType === type}
            onClick={() => set({ buyerType: type })}
          >
            {buyerTypeLabels[type]}
          </button>
        ))}
      </div>
      {value.buyerType === 'company' && (
        <>
          <label className="field">
            <span>發票抬頭</span>
            <input className="input" maxLength={60} value={value.buyerName} placeholder="例：木與光股份有限公司" onChange={(e) => set({ buyerName: e.target.value })} />
          </label>
          <label className="field">
            <span>統一編號</span>
            <input className="input" inputMode="numeric" maxLength={8} value={value.taxId} placeholder="8 位數字" onChange={(e) => set({ taxId: onlyDigits(e.target.value) })} />
          </label>
        </>
      )}
      {value.buyerType === 'personal' && (
        <>
          <label className="field">
            <span>買受人姓名（選填）</span>
            <input className="input" maxLength={30} value={value.buyerName} placeholder={personPlaceholder} onChange={(e) => set({ buyerName: e.target.value })} />
          </label>
          <label className="field">
            <span>手機條碼載具（選填）</span>
            <input
              className="input"
              maxLength={8}
              autoCapitalize="characters"
              value={value.carrier}
              placeholder="例：/ABC1234"
              onChange={(e) => set({ carrier: e.target.value.toUpperCase() })}
            />
            <span className="hint">沒有載具就留空。</span>
          </label>
        </>
      )}
    </>
  )
}

export default InvoiceInfoFields
