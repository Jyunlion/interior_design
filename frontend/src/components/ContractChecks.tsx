import { Link } from 'react-router'
import type { ConstructionContractInput, ContractFacts } from '../api/types.ts'
import { missingFacts, templateDifferences, type MissingPlace } from '../lib/contractChecks.ts'
import { listPath, type CaseFormPart, caseFormPath } from '../lib/casePlaces.ts'
import { needTitle } from '../lib/needs.ts'
import { studioLink } from '../lib/studioProfile.ts'
import SeenBy from './SeenBy.tsx'
import '../styles/contract.css'

type Props = { caseId: number; input: ConstructionContractInput; facts: ContractFacts; onClientAddress: () => void }

const factParts: Record<string, CaseFormPart> = { 預計開工日: 'dates', 預計完工日: 'dates', 保固月數: 'warranty' }

function placePath(place: Exclude<MissingPlace, 'clientAddress'>, caseId: number, [first]: string[]): string {
  if (place === 'studio') {
    return studioLink(window.location.pathname, 'contract')
  }
  if (place === 'payments') {
    return `/cases/${caseId}?tab=payments`
  }
  const part = factParts[first]
  return part ? caseFormPath(caseId, part, window.location.pathname) : `/cases/${caseId}/edit?return=${encodeURIComponent(window.location.pathname)}`
}

function ContractChecks({ caseId, input, facts, onClientAddress }: Props) {
  const missing = missingFacts(input, facts)
  const differences = templateDifferences(input, facts)
  const { needsLeft = [] } = facts
  if (missing.length + differences.length + needsLeft.length === 0) {
    return null
  }
  return (
    <section className="card stack" aria-labelledby="contract-checks-title">
      <h2 id="contract-checks-title">
        傳送前看一下
        <SeenBy who="me" />
      </h2>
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
                <Link className="button button--secondary button--small" aria-label={`去填${names.join('、')}`} to={placePath(place, caseId, names)}>
                  去填
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {needsLeft.length > 0 && (
        <>
          <h3 className="contract-differences__title">業主一定要的，還有 {needsLeft.length} 項沒著落</h3>
          <ul className="contract-checks">
            {needsLeft.map((need) => (
              <li key={need.id}>
                <span>
                  {needTitle(need)}
                  {need.lost && '（接的東西刪掉了）'}
                </span>
                <Link className="button button--secondary button--small" aria-label={`去看${needTitle(need)}`} to={`${listPath('needs', caseId)}?item=${need.id}`}>
                  去看
                </Link>
              </li>
            ))}
          </ul>
        </>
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
