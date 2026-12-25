import { Navigate, Route, Routes, useParams } from 'react-router'
import { siteTabPath } from '../lib/useSpotCase.ts'
import '../styles/photo-spots.css'
import NewSpotPage from './NewSpotPage.tsx'
import NotFoundPage from './NotFoundPage.tsx'
import PhotoSpotPage from './PhotoSpotPage.tsx'
import ShootSpotsPage from './ShootSpotsPage.tsx'

function SpotStripPlace() {
  return <Navigate to={siteTabPath(Number(useParams().caseId))} state={{ siteTool: 'spots' }} replace />
}

function PhotoSpotPages() {
  return (
    <Routes>
      <Route index element={<SpotStripPlace />} />
      <Route path="new" element={<NewSpotPage />} />
      <Route path="shoot" element={<ShootSpotsPage />} />
      <Route path=":spotId" element={<PhotoSpotPage />} />
      <Route path=":spotId/shoot" element={<ShootSpotsPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default PhotoSpotPages
