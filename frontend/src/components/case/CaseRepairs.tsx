import { useState } from 'react'
import type { Case, RepairRequest } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import { repairCrewMessage } from '../../lib/repairs.ts'
import { lineShareUrl } from '../../lib/share.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import StatusBadge from '../StatusBadge.tsx'
import ConcealedPhotos from './ConcealedPhotos.tsx'
import { useConcealedPhotos } from './useConcealedPhotos.ts'
import { casePageApi } from '../../api/casePage.ts'
import { punchApi } from '../../api/punch.ts'
import { photoUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

function CaseRepairs({ caseData, onChanged }: { caseData: Case; onChanged: () => void }) {
  const [repairs, setRepairs] = useState<RepairRequest[]>([])
  const [error, setError] = useState('')
  const concealed = useConcealedPhotos(caseData.id)

  const { load } = useFreshLoad(caseData.id, () => casePageApi.listRepairs(caseData.id), setRepairs, (failure) => setError(errorMessage(failure)))

  async function toggle(repair: RepairRequest) {
    try {
      await punchApi.setRepairHandled(repair.id, repair.status === 'open')
      setError('')
      load()
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (repairs.length === 0) {
    return <ErrorText message={error} />
  }
  return (
    <div className="stack">
      <h2>業主報修</h2>
      <ErrorText message={error} />
      <ConcealedPhotos groups={concealed} hint="敲牆前先看管線和防水怎麼做的。" />
      <ul className="group">
        {repairs.map((repair) => (
          <li key={repair.id} className="group__item">
            <div className="row">
              <span className="group__title">{repair.location || '報修'}</span>
              <StatusBadge status={repair.status} label={repair.status === 'open' ? '還沒處理' : undefined} />
            </div>
            {repair.description && <p className="pre-wrap">{repair.description}</p>}
            <span className="muted">
              {repair.reporter} {formatNearDate(repair.createdAt)} 從進度連結回報
            </span>
            <PhotoLinks ids={repair.photoIds} srcFor={photoUrl} alt="報修照片" />
            <div className="button-row">
              {repair.status === 'open' && (
                <a className="button button--line button--small" href={lineShareUrl(repairCrewMessage(caseData, repair))} target="_blank" rel="noreferrer">
                  傳給師傅
                </a>
              )}
              <button type="button" className="button button--secondary button--small" onClick={() => toggle(repair)}>
                {repair.status === 'open' ? '標記已處理' : '改回還沒處理'}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default CaseRepairs
