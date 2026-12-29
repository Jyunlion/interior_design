import type { Case, Warranty } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import WarrantyCheckin from './WarrantyCheckin.tsx'

function ExpiringWarranty({ caseData, warranty, onSent }: { caseData: Case; warranty: Warranty; onSent: () => void }) {
  return (
    <div className="notice notice--warning stack">
      <p>
        保固 {slashDate(warranty.startsOn)} 起至 {slashDate(warranty.endsOn)}，剩 {warranty.daysLeft} 天。到期前邀業主檢查一次，有問題請他用進度連結拍照報修。
      </p>
      <WarrantyCheckin caseData={caseData} warranty={warranty} onSent={onSent} />
    </div>
  )
}

export default ExpiringWarranty
