import { Route, Routes } from 'react-router'
import '../styles/photo-spots.css'
import NewSpotPage from './NewSpotPage.tsx'
import PhotoSpotPage from './PhotoSpotPage.tsx'
import ShootSpotsPage from './ShootSpotsPage.tsx'

function PhotoSpotPages() {
  return (
    <Routes>
      <Route path="new" element={<NewSpotPage />} />
      <Route path="shoot" element={<ShootSpotsPage />} />
      <Route path=":spotId" element={<PhotoSpotPage />} />
      <Route path=":spotId/shoot" element={<ShootSpotsPage />} />
    </Routes>
  )
}

export default PhotoSpotPages
