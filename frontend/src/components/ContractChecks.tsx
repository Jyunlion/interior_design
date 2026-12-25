import { Link } from 'react-router'
import type { ConstructionContractInput, ContractFacts } from '../api/types.ts'
import { missingFacts, templateDifferences, type MissingPlace } from '../lib/contractChecks.ts'
import { studioLink } from '../lib/studioProfile.ts'
import '../styles/contract.css'

type Props = { caseId: number; input: ConstructionContractInput; facts: ContractFacts; onClientAddress: () => void }

function placePath(place: Exclude<MissingPlace, 'clientAddress'>, caseId: number): string {
  if (place === 'studio') {
    return studioLink(window.location.pathname, 'contract')
  }
  return place === 'case' ? `/cases/${caseId}/edit?return=${encodeURIComponent(window.location.pathname)}` : `/cases/${caseId}?tab=payments`
}

function ContractChecks({ caseId, input, facts, onClientAddress }: Props) {
  const missing = missingFacts(input, facts)
  const differences = templateDifferences(input, facts)
  if (missing.length === 0 && differences.length === 0) {
    return null
  }
  return (
    <section className="card stack" aria-labelledby="contract-checks-title">
      <h2 id="contract-checks-title">傳送前看一下</h2>
      <p className="hint">業主看不到這一塊。</p>
      {missing.length > 0 && (
        <ul className="contract-checks" aria-label="還沒填">
          {missing.map(({ place, names, required }) => (
            <li key={place}>
              <span>
                {required ? '要先填：' : '還沒填：'}
                {names.join('、')}
              </span>
              {place === 'clientAddress' ? (
                <button type="button" className="button button--secondary button--small" aria-label="去填業主通訊地址" onClick={onClientAddress}>
                  去填
                </button>
              ) : (
                <Link className="button button--secondary button--small" aria-label={`去填${names.join('、')}`} to={placePath(place, caseId)}>
                  去填
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {differences.length > 0 && (
        <>
          <h3 className="contract-differences__title">和政府的合約範本不同，容易有爭議</h3>
          <ul className="contract-differences">
            {differences.map((difference) => (
              <li key={difference}>{difference}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

export default ContractChecks
