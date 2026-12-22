import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { Case, RepairRequest } from '../../api/types.ts'
import { formatDate } from '../../lib/format.ts'
import { repairCrewMessage } from '../../lib/repairs.ts'
import { lineShareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import StatusBadge from '../StatusBadge.tsx'
import ConcealedPhotos from './ConcealedPhotos.tsx'
import { useConcealedPhotos } from './useConcealedPhotos.ts'

function CaseRepairs({ caseData, onChanged }: { caseData: Case; onChanged: () => void }) {
  const [repairs, setRepairs] = useState<RepairRequest[]>([])
  const [error, setError] = useState('')
  const concealed = useConcealedPhotos(caseData.id)

  const load = useCallback(() => {
    api
      .listRepairs(caseData.id)
      .then(setRepairs)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  useEffect(load, [load])

  async function toggle(repair: RepairRequest) {
    try {
      await api.setRepairHandled(repair.id, repair.status === 'open')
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
              <StatusBadge status={repair.status} />
            </div>
            <p className="pre-wrap">{repair.description}</p>
            <span className="muted">
              {repair.reporter} {formatDate(repair.createdAt)} 從進度連結回報
            </span>
            {repair.photoIds.length > 0 && (
              <div className="photo-grid">
                {repair.photoIds.map((id) => (
                  <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
                    <img src={thumbUrl(photoUrl(id))} alt="報修照片" loading="lazy" />
                  </a>
                ))}
              </div>
            )}
            <div className="button-row">
              {repair.status === 'open' && (
                <a className="button button--line button--small" href={lineShareUrl(repairCrewMessage(caseData, repair))} target="_blank" rel="noreferrer">
                  傳給師傅
                </a>
              )}
              <button type="button" className="button button--secondary button--small" onClick={() => toggle(repair)}>
                {repair.status === 'open' ? '標記已處理' : '改回處理中'}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default CaseRepairs
