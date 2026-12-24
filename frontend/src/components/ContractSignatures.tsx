import type { ConstructionContract } from '../api/types.ts'
import { formatDateTime } from '../lib/format.ts'
import SignatureImage from './SignatureImage.tsx'
import '../styles/contract.css'

function ContractSignatures({ contract, src }: { contract: ConstructionContract; src: string }) {
  return (
    <section className="stack" aria-labelledby="contract-signatures-title">
      <h2 id="contract-signatures-title">簽名</h2>
      <div className="contract-signatures">
        <div className="stack">
          <span className="muted">業主</span>
          <SignatureImage src={src} name={contract.confirmedBy} />
          <span className="muted">{formatDateTime(contract.confirmedAt)}</span>
        </div>
        <div className="stack">
          <span className="muted">設計師</span>
          <span className="contract-seal" />
          <strong>{contract.facts.studio.name}</strong>
          {contract.sentAt && <span className="muted">{formatDateTime(contract.sentAt)} 提出</span>}
        </div>
      </div>
    </section>
  )
}

export default ContractSignatures
