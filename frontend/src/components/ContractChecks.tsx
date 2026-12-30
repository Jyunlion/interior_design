import { Link } from 'react-router'
import type { ConstructionContractInput, ContractFacts } from '../api/types.ts'
import { templateDifferences, type ContractBlank } from '../lib/contractChecks.ts'
import { listPath } from '../lib/casePlaces.ts'
import { needTitle } from '../lib/needs.ts'
import SeenBy from './SeenBy.tsx'
import '../styles/contract.css'

type Props = { caseId: number; input: ConstructionContractInput; facts: ContractFacts; blanks: ContractBlank[]; onNextBlank: () => void }

function ContractChecks({ caseId, input, facts, blanks, onNextBlank }: Props) {
  const differences = templateDifferences(input, facts)
  const { needsLeft = [] } = facts
  if (blanks.length + differences.length + needsLeft.length === 0) {
    return null
  }
  const required = blanks.filter((blank) => blank.required).length
  return (
    <section className="card stack" aria-labelledby="contract-checks-title">
      <h2 id="contract-checks-title">
        傳送前看一下
        <SeenBy who="me" />
      </h2>
      {blanks.length > 0 && (
        <button type="button" className="contract-check contract-check--blank" onClick={onNextBlank}>
          <span className="contract-check__text">
            還有 {blanks.length} 格沒填
            {required > 0 && <span className="contract-check__detail">{required} 格要先填才能傳</span>}
          </span>
          <span aria-hidden="true">↓</span>
        </button>
      )}
      {needsLeft.length > 0 && (
        <Link className="contract-check" to={needsLeft.length === 1 ? `${listPath('needs', caseId)}?item=${needsLeft[0].id}` : listPath('needs', caseId)}>
          <span className="contract-check__text">
            業主一定要的，還有 {needsLeft.length} 項沒著落
            <span className="contract-check__detail contract-check__names">{needsLeft.map((need) => `${needTitle(need)}${need.lost ? '（接的東西刪掉了）' : ''}`).join('、')}</span>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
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
