import { Link } from 'react-router'
import type { ConstructionContract } from '../../api/types.ts'
import { contractPath, contractStatusLabel, isOpenContract } from '../../lib/contractStatus.ts'
import { formatDate } from '../../lib/format.ts'
import { openedLabel } from '../../lib/linkOpens.ts'
import StatusBadge from '../StatusBadge.tsx'
import { formatDay } from '../../lib/dateText.ts'
import type { FindOpen } from '../../lib/useLinkOpens.ts'

type Props = { contracts: ConstructionContract[]; findOpen: FindOpen; today: string; onStart: () => void }

function detail(latest: ConstructionContract, findOpen: FindOpen, today: string): string {
  if (latest.status === 'confirmed') {
    return `第 ${latest.version} 版・${latest.confirmedBy} ${formatDate(latest.confirmedAt ?? '')} 簽名`
  }
  if (latest.quoteOutdated) {
    return '業主簽了更新的報價，要做新版合約'
  }
  if (!isOpenContract(latest)) {
    return `第 ${latest.version} 版`
  }
  const opened = openedLabel(findOpen('construction_contract', latest.id))
  return latest.signableFrom > today ? `${formatDay(latest.signableFrom)}起可以簽名・${opened}` : opened
}

function ContractRow({ contracts, findOpen, today, onStart }: Props) {
  const latest = contracts[0]
  if (!latest) {
    return (
      <button type="button" className="group__link measure-link" onClick={onStart}>
        <span className="group__main">
          <span className="group__title">工程合約書</span>
          <span className="muted">用簽回的報價做一份給業主簽</span>
        </span>
        <span aria-hidden="true">›</span>
      </button>
    )
  }
  const signed = contracts.find((contract) => contract.status === 'confirmed')
  return (
    <Link className="group__link measure-link" to={contractPath(latest.id)}>
      <span className="group__main">
        <span className="group__title">
          工程合約書 <StatusBadge status={latest.status} label={contractStatusLabel(latest)} />
        </span>
        <span className="muted">{detail(latest, findOpen, today)}</span>
        {signed && signed !== latest && <span className="muted">第 {signed.version} 版業主已簽名</span>}
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

export default ContractRow
