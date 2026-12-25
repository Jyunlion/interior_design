import { Route, Routes } from 'react-router'
import '../styles/photo-spots.css'
import '../styles/punch-walk.css'
import NotFoundPage from './NotFoundPage.tsx'
import RecheckEndPage from './RecheckEndPage.tsx'
import RecheckPage from './RecheckPage.tsx'
import WalkEndPage from './WalkEndPage.tsx'
import WalkPage from './WalkPage.tsx'

function PunchWalkPages() {
  return (
    <Routes>
      <Route index element={<WalkPage />} />
      <Route path="end" element={<WalkEndPage />} />
      <Route path="recheck" element={<RecheckPage />} />
      <Route path="rechecked" element={<RecheckEndPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default PunchWalkPages
