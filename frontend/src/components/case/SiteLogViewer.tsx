import { useContext } from 'react'
import { useNavigate } from 'react-router'
import type { Case, SiteLog } from '../../api/types.ts'
import { CaseDimensionsContext, drawPath, mayDraw } from '../../lib/caseDimensions.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import PhotoViewer, { type ViewerAction } from '../present/PhotoViewer.tsx'
import { photoUrl } from '../../api/fileUrls.ts'

type Props = { caseData: Case; logs: SiteLog[]; viewed: number; onClose: () => void }

function SiteLogViewer({ caseData, logs, viewed, onClose }: Props) {
  const navigate = useNavigate()
  const dimensions = useContext(CaseDimensionsContext)
  const photos = logs.flatMap((log) => log.photoIds.map((id, index) => viewerPhoto(id, `${log.logDate} 照片 ${index + 1}`, formatPlanDay(log.logDate), log.captions?.[id])))
  const start = photos.findIndex(({ item }) => item.photoId === viewed)
  const actions: ViewerAction[] = caseData.archivedAt
    ? []
    : [
        { label: '標尺寸', run: (photoId) => void navigate(drawPath(caseData.id, photoId)), offered: (photoId) => mayDraw(dimensions, photoId) },
        { label: '之後都從這個角度拍', run: (photoId) => void navigate(`/cases/${caseData.id}/spots/new?photo=${photoId}`, { replace: true }) },
      ]
  return start < 0 ? null : <PhotoViewer photos={photos} start={start} photoSrc={photoUrl} actions={actions} onClose={onClose} />
}

export default SiteLogViewer
