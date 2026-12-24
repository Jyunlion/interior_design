import { useNavigate } from 'react-router'
import { photoUrl } from '../../api/client.ts'
import type { Case, SiteLog } from '../../api/types.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import PhotoViewer from '../present/PhotoViewer.tsx'

type Props = { caseData: Case; logs: SiteLog[]; viewed: number; onClose: () => void }

function SiteLogViewer({ caseData, logs, viewed, onClose }: Props) {
  const navigate = useNavigate()
  const photos = logs.flatMap((log) => log.photoIds.map((id, index) => viewerPhoto(id, `${log.logDate} 照片 ${index + 1}`, formatPlanDay(log.logDate), log.captions?.[id])))
  const start = photos.findIndex(({ item }) => item.photoId === viewed)
  const action = caseData.archivedAt
    ? undefined
    : { label: '之後都從這個角度拍', run: (photoId: number) => void navigate(`/cases/${caseData.id}/spots/new?photo=${photoId}`, { replace: true }) }
  return start < 0 ? null : <PhotoViewer photos={photos} start={start} photoSrc={photoUrl} action={action} onClose={onClose} />
}

export default SiteLogViewer
